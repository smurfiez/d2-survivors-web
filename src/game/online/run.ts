// An online run as the game plays it (HOR-7089; the design, section 5, docs/reference/online.md "Online runs"): the
// ticket the server hands out, the batches the game sends while it plays, and how it ends. The server's account object
// owns the save; a run plays on the game's copy as offline play does on the device's save, and every batch sends what
// it changed since the save the server last confirmed (runPatch.ts), with the turns the act's input log recorded
// (inputLog.ts) and the world's checksum, so the server checks it and keeps it for the act's replay.
//
// - **When a batch goes:** every `every` ms of the ticket (5 minutes, 30 s in Hardcore since 24 Nov), and at once for a death, a boss's
//   fall and the run's end. An act's start sends one and asks for the act's seed, which the server gives only then.
// - **No answer:** the batch is kept and sent again, later each time, everything since the last confirmed in one. Past
//   the ticket's `silence` the server has ended the run: the hero keeps what it confirmed, and the copy becomes it.
// - **Hardcore's tail:** the turns since the last batch are kept on the device (localStorage) every second, so a page
//   that went without its end (a reload, a crash, a cut connection) sends them as it opens again (recoverRuns), and the
//   server keeps them for the replay that decides whether she died.
// - **Pauses and loads** are timed, so the server can tell a pause from slow motion (runLimits.ts, server-side). The
//   level-up's cards are timed apart from the pauses (`picking`): they don't count toward a ranked run's pause cap (the
//   owner's decision 8, 8 Nov), and pauseLeftMs says what's left of it for the Esc menu. Each stop goes into the turns
//   at its tick too (the `stop` command, HOR-7466): the server credits a batch's stop time only where its turns show the
//   run stood, so slow motion can't claim the time it saves as pauses.
// - **A lost connection's countdown:** cutOffAt says when the server ends the run by its silence if nothing gets through
//   (the owner's decision 7, 8 Nov).
// - **An online update** (HOR-7716): each batch's answer carries online play's notice where there's one (an update
//   coming, online shut), which the game warns with. While its last said shut, or once the update it warned of is due
//   (HOR-8688: a batch every 30 s, or 5 minutes, may never land between the shut and the line going down), the server
//   ends no run by its silence, and the run waits HELD_SILENCE_MS for an answer before it gives up, so a call dropped as
//   the server changes is sent again, not lost. The same while the server answers with its own errors (a 5xx: D1 or R2
//   failing, HOR-7725): an outage of ours, whose alarm ends no run meanwhile either (online/src/account.ts serverFault).
import { STEP_EVERY, STEP_UPTO, STEPS_MOST, stepHex, TRAIL_EVERY, TRAIL_MOST, type BatchCheck, type StepTrail, type Trail } from '../../../online/src/batchCheck.ts';
import { stableJson, textHash } from '../../../online/src/saveHash.ts';
import type { Command } from '../commands.ts';
import { readTurns, TurnWriter, type LoggedTurn } from '../inputLog.ts';
import type { Intent } from '../intent.ts';
import type { Save } from '../meta.ts';
import { apply, type ActionBody, type ActionEnv } from '../saveActions.ts';
import { diagnostics, integrityNote } from '../diagnostics.ts';
import { redraftsAfter, type OpenRedrafts } from '../redraftSteps.ts';
import { isTransientWsError, requestWsOfferSeed, turnsHash as turnsHashOf, wsErrorCode, type BatchAnswer, type OnlineClient, type OnlineNotice, type RunAsk, type RunEnded, type RunState, type RunTicket, type RunTrouble, type UpdateNotice } from './api.ts';
import type { UnrankedCause } from './unranked.ts';
import { noteRunBegan, type ActDiag } from './pageSession.ts';
import { diffSave } from './runPatch.ts';
import type { OnlineMode, OnlineSync } from './sync.ts';

/** What stops a run's clock: a pause, a loading screen, or the level-up's cards. */
export type StopKind = 'pause' | 'load' | 'pick';

/** How the game ends a run: a death, a win (Baal, a tier's boss), Save and Exit, the page closed. */
export type GameEnd = 'death' | 'won' | 'quit' | 'left';

/** The events a batch carries beside its turns (online/src/runs.ts EVENT_KINDS). */
export type RunEventKind = 'death' | 'boss' | 'won' | 'level' | 'codex';

/**
 * A LOOT FILTER decision on a unique, a set item or a runeword (HOR-8711, OnlineRun.judged): the run's tick, the item's
 * id and name, the Uniques tab copy's id it was measured against (null: none kept) and what the filter did.
 */
export type KeptNote = [tick: number, item: string, name: string, kept: string | null, action: string];

/** The room a batch's log may fill (online/src/runs.ts readBatch: 16,384 characters), a margin kept. */
export const LOG_ROOM = 15_000;
/** The most decisions waiting at once (OnlineRun.judged): a batch's log takes about 200. */
export const KEPT_MOST = 1_000;

/**
 * The act's diag as the batch's log has room for it beside `logLength` (the rest of the log, as JSON): whole, or without
 * the stack frames of its actions taken outside the game's doors (HOR-9108, `unpressed.first`, up to about 2 KB) where
 * they would take it past LOG_ROOM. A diagnosis never costs a batch the server would refuse as too long.
 */
export function fitDiag(diag: ActDiag | null, logLength: number): ActDiag | null {
  if (!diag?.unpressed || logLength + JSON.stringify(diag).length <= LOG_ROOM) return diag;
  return { ...diag, unpressed: { kinds: diag.unpressed.kinds, first: [] } };
}

/**
 * `log` with as many of `notes` as its room takes, first first, under `kept`, and how many: the rest wait for the next
 * batch. None goes where the act's header and tail alone fill it, so they never wait for a note.
 */
export function withKept<L extends { header?: unknown; tail?: unknown[] }>(log: L, notes: readonly KeptNote[]): { log: L & { kept?: KeptNote[] }; notes: number } {
  if (!notes.length) return { log, notes: 0 };
  let room = LOG_ROOM - JSON.stringify(log).length - ',"kept":[]'.length;
  let taken = 0;
  for (const note of notes) {
    const size = JSON.stringify(note).length + 1;
    if (size > room) break;
    room -= size;
    taken++;
  }
  return taken ? { log: { ...log, kept: notes.slice(0, taken) }, notes: taken } : { log, notes: 0 };
}

/** What the run tells the game. */
export interface RunHooks {
  /** The run is over, by the game's end or the server's; the copy is the server's save. */
  ended(end: RunEnded): void;
  /** The server can't be reached (true; the run goes on trying), or can again (false). */
  trouble(on: boolean): void;
  /** Online play's notice as of a batch's answer (HOR-7716): null, none (open, no update coming). */
  notice?(notice: OnlineNotice | null): void;
  /** The server stopped ranking the run, by this rule (HOR-9459): once, at the first answer that says so. */
  unranked?(cause: UnrankedCause): void;
  /**
   * The save actions' gear env (Game.actionEnv): the hero's and her hirelings' dolls, needed when the run replays a
   * server-applied action on its confirmed copy (a `wear` on a hireling needs his doll; heroGear alone refuses 'gone').
   */
  actionEnv?(): ActionEnv;
}

/**
 * How long a run waits for an answer while online play is shut or its update is due (HOR-7716), against the ticket's
 * silence otherwise: the server ends no run by its silence then, and the batch it sends at last still fits one
 * (online/src/runLimits.ts BATCH_TICKS_MOST, 660 s). 120 s held a Hardcore page through 110 s of no answers at 10 s
 * batches; at 30 s ones (HOR-8536) its last answer may be 30 s before the line goes down, and Hardcore's own silence is
 * 90 s, so 3 minutes since HOR-8688: 150 s at least of a restart's refused calls and slow first answers.
 */
export const HELD_SILENCE_MS = 180_000;

/** Where a Hardcore run's tail is kept on the device, by mode. */
export const TAIL_KEY = (mode: OnlineMode) => `d2s:online-tail:${mode}`;
/**
 * The tails of older runs still unsent, by mode (HOR-8446): a run given up on (its line down past the silence, a call
 * refused) keeps its tail at TAIL_KEY for the next page, and another hero's run started meanwhile took that place every
 * second, so the first hero's tail was gone and she stayed locked for good. Moved here instead, and sent as the next
 * run begins, at the next start and as a page opens.
 */
export const TAILS_ASIDE_KEY = (mode: OnlineMode) => `d2s:online-tails:${mode}`;
/** The most older tails a device keeps aside: the oldest goes past them. */
const TAILS_ASIDE_MOST = 8;
/**
 * The run this device plays in a mode, while it's open: a page that opens and finds it open on the server knows it as
 * its own (one tab plays at a time, oneTab.ts), not another device's still playing.
 */
export const RUN_KEY = (mode: OnlineMode) => `d2s:online-run:${mode}`;

/** A tail as the device keeps it: the turns since the run's last confirmed batch. */
export interface StoredTail {
  run: string;
  act: number;
  from: number;
  count: number;
  turns: string;
  log: string | null;
}

/** Bytes as base64, in a browser, the desktop app or Node. */
export function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** `turns` as the server keeps them: TurnWriter's bytes, in base64. */
export function encodeTurns(turns: readonly LoggedTurn[]): string {
  const w = new TurnWriter();
  for (const t of turns) w.write(t.intent, t.commands);
  return toBase64(w.bytes());
}

/**
 * A kept tail from tick `ticks` on, in act `act` where nothing of it is left (HOR-7484): the server confirmed a batch
 * whose answer never came, so the tail still holds that batch's ticks. Each batch's turns are written from a fresh
 * state (encodeTurns), so the rest are read and written again. Null where they don't read.
 */
export function tailFrom(tail: StoredTail, ticks: number, act: number): StoredTail | null {
  const skip = ticks - tail.from;
  if (skip <= 0) return tail;
  if (skip >= tail.count) return { ...tail, act, from: ticks, count: 0, turns: '' };
  try {
    const turns = readTurns(Uint8Array.from(atob(tail.turns), (c) => c.charCodeAt(0)), tail.count).slice(skip);
    return { ...tail, from: ticks, count: turns.length, turns: encodeTurns(turns) };
  } catch {
    return null;
  }
}

/**
 * A kept tail sent, and sent again past the ticks the server holds where it answers that it starts before them
 * (`behind` with `trim`, HOR-7484). The last answer, and the tail as last sent.
 */
export async function sendTail(client: OnlineClient, mode: OnlineMode, tail: StoredTail): ReturnType<OnlineClient['runTail']> {
  const answer = await client.runTail(mode, tail);
  const at = answer.body as { trim?: boolean; ticks?: number; act?: number };
  if (answer.status !== 409 || !at.trim || typeof at.ticks !== 'number' || at.ticks <= tail.from) return answer;
  const past = tailFrom(tail, at.ticks, typeof at.act === 'number' ? at.act : tail.act);
  return past ? client.runTail(mode, past) : answer;
}

/** `tail` sent; dropped once the server took it or answered for its run, else kept for the next try. */
async function sendKept(client: OnlineClient, mode: OnlineMode, tail: StoredTail) {
  const answer = await sendTail(client, mode, tail);
  if (answer.status === 200 || answer.status === 404 || answer.status === 409 || answer.status === 400) dropTail(mode, tail.run);
  return answer;
}

/** The tails of older runs this device keeps aside (HOR-8446), sent one by one. */
export async function sendTailsAside(client: OnlineClient, mode: OnlineMode) {
  for (const tail of tailsAside(mode)) await sendKept(client, mode, tail);
}

/** Every tail this device keeps for `mode` (its last run's and those aside), sent; each dropped once the server answered for its run. */
async function sendKeptTail(client: OnlineClient, mode: OnlineMode) {
  await sendTailsAside(client, mode);
  const kept = storedTail(mode);
  if (kept) await sendKept(client, mode, kept);
}

/**
 * A run open on the server with a batch this recently is another device's, still playing: as long as the server itself
 * holds it alive (its silence and grace, online/src/runLimits.ts SILENCE_MS + SILENCE_GRACE_MS). HOR-7753: it was 45 s,
 * and a run paused in a hidden tab, whose browser fires its timer once a minute, was ended by a second device just
 * opening PLAY ONLINE: its progress since its last batch lost, a Hardcore hero locked. The server tells `quiet` on
 * Softcore's old 30 s rhythm (online/src/runLimits.ts quietOf, HOR-8536): half the real time in Softcore, whose
 * batches go every 60 s and whose silence is 120 s, so this holds for either rhythm with no change here.
 */
const QUIET_ALIVE_MS = 75_000;

const storage = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** A copy of a save as plain JSON. */
const copyOf = (save: unknown): Save => JSON.parse(JSON.stringify(save)) as Save;

/** Retries without an answer before the HUD says so. */
const TRIES_TOLD = 2;
/** The start's integrity note, or none where reading it failed: a start is never held up by it. */
function safeNote() {
  try {
    return integrityNote();
  } catch {
    return undefined;
  }
}

/** The pause cap where a ticket doesn't say it (online/src/runLimits.ts PAUSE_MOST_MS). */
const PAUSE_MOST_MS = 10 * 60_000;
/** `differs` answered this many times in a row: the copy can't be brought to the server's, and the run gives up. */
const DIFFERS_MOST = 3;
/**
 * A ticket's call lost on the way is asked again at once, after these waits (ms), with the same key (HOR-7491): most of
 * the 45 s the server answers it with the run it opened (runLimits.ts TICKET_AGAIN_MS; a try after a call stalled till
 * CALL_WAIT_MS comes 21 s on, then 43 s, HOR-8929), since a player pressing again
 * after the game says it can't reach the server may well be past it (the soak at 35% of calls lost: 1 start in 14).
 */
const TICKET_AGAIN_AFTER = [1000, 2000, 3000, 4000];
/**
 * How long a start pressed again keeps the key of the ask whose answer was lost (HOR-7491): the server answers the run
 * that ask opened while it never began (online/src/runLimits.ts TICKET_AGAIN_MS, 45 s from its start), and ends it as a
 * reload after.
 */
const KEY_KEPT_MS = 15_000;
/**
 * A newer start's waits, ms, while this run's end goes again (settle, HOR-7703): the end's call lost once on a flaky
 * line, the start left the run between two tries and its end was never sent again.
 */
const END_AGAIN_AFTER = [500, 1000, 2000, 4000];
/** The ask whose answer never came, by mode: pressed again soon for the same run, it goes with the same key. */
const lostAsks = new Map<OnlineMode, { key: string; same: string; at: number }>();

/** A fresh ask's key: 16 of [0-9a-z], from the platform's crypto (every browser, the app and Node have it). */
function askKey() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('');
}
/** The page's guard failures a batch carries (HOR-8129): the count since the run began, and the first's system and moment. */
export interface GuardFails {
  count: number;
  first: { where: string; act: number; tick: number } | null;
}
/** The most a count says, and a system's name's length: a diagnosis, kept small. */
export const GUARD_FAILS_MOST = 1_000_000;
export const GUARD_WHERE_MOST = 64;

/** `behind` answered this many times in a row: the server holds the run where this page can't follow (HOR-7484). */
const BEHIND_MOST = 3;

type Clock = () => number;

export { TRAIL_EVERY };
/** The most checksums kept for the trail while no batch goes (a run whose batches can't go keeps its first ones). */
const TRAIL_KEPT = 10 * TRAIL_MOST;

/**
 * The trail a batch of the run's ticks after `from` up to `to` carries (HOR-8849): its checksums taken in those ticks,
 * TRAIL_EVERY apart from the first, TRAIL_MOST at most; none where none was taken.
 */
export function trailFor(taken: readonly [tick: number, sum: number][], from: number, to: number): Trail | null {
  const sums: number[] = [];
  let first = -1;
  for (const [tick, sum] of taken) {
    if (tick <= from || tick > to) continue;
    if (first < 0) first = tick;
    if (tick !== first + sums.length * TRAIL_EVERY || sums.length >= TRAIL_MOST) break;
    sums.push(sum);
  }
  return sums.length ? { from: first, sums } : null;
}

export { STEP_EVERY, STEP_UPTO };
/** The most opening steps kept while no batch goes: a run's first acts' (each act's are STEPS_MOST). */
const STEPS_KEPT = 8 * STEPS_MOST;

/**
 * An opening step taken (HOR-9268, OnlineRun.stepSums): the run's tick of the batch it goes with (`owner`: the act's
 * start is read before its first tick, so it goes with the batch that carries that tick), the run's tick it was read at,
 * and the parts' hashes as hex (batchCheck.ts stepHex).
 */
export type StepTaken = [owner: number, tick: number, hex: string];

/**
 * The opening steps a batch of the run's ticks after `from` up to `to` carries (HOR-9268): those it owns, STEP_EVERY
 * apart from the first, STEPS_MOST at most; none where none was taken.
 */
export function stepsFor(taken: readonly StepTaken[], from: number, to: number): StepTrail | null {
  const sums: string[] = [];
  let first = -1;
  for (const [owner, tick, hex] of taken) {
    if (owner <= from || owner > to) continue;
    if (first < 0) first = tick;
    if (tick !== first + sums.length * STEP_EVERY || sums.length >= STEPS_MOST) break;
    sums.push(hex);
  }
  return sums.length ? { from: first, sums } : null;
}

export class OnlineRun {
  readonly ticket: RunTicket;
  readonly mode: OnlineMode;
  private readonly client: OnlineClient;
  private readonly sync: OnlineSync;
  private readonly hooks: RunHooks;
  private readonly clock: Clock;
  /** The world's checksum now (checksum.ts), as each batch ends. */
  sum: () => number = () => 0;
  /**
   * The checksum's parts and a few plain numbers, read in the same moment as `sum` (HOR-8070, online/src/batchCheck.ts):
   * what a replay that parts from the batch names. Null where the game gives none.
   */
  /** The world's check (Game.ts batchCheck): `end`, the run's end batch's, with its sub-hashes of every part (HOR-8019). */
  check: (end?: boolean) => BatchCheck | null = () => null;
  /**
   * The act as the page plays it (HOR-8849, pageSession.ts actDiag), on each batch's log as `diag`: kept by the server
   * with the batch for a moderator, read by no replay, held by no checksum. Null where the game gives none.
   */
  diag: () => ActDiag | null = () => null;
  /** The world's checksum every TRAIL_EVERY ticks of the act (trailed, HOR-8849): each at the run's tick it was taken at. */
  private trail: [tick: number, sum: number][] = [];
  /** The world's checksum by part at each act's start and every STEP_EVERY ticks to STEP_UPTO (stepSums, HOR-9268). */
  private steps: StepTaken[] = [];

  /** The save the server last confirmed: the base each batch's changes are made from. */
  private confirmed: Save;
  /** The re-drafts open as the server holds them (redraftSteps.ts): each applied with the confirmed save. */
  private confirmedRedrafts: OpenRedrafts;
  /** Bumped whenever `confirmed` or `confirmedRedrafts` is replaced, so a stale heal never overwrites a newer one. */
  private confirmedSeq = 0;
  /** A confirmed save reload under way (self-heal after a mid-run action), awaited before the next batch. */
  private confirmedSync: Promise<void> | null = null;
  /** The last batch confirmed, the chain's link after it, and the run's ticks then. */
  private n = 0;
  private chain: string;
  private ticks = 0;
  /** The act the turns are played in (1: the ticket's), and its seed. */
  act: number;
  /** Turns since the last confirmed batch, and what goes with them. */
  private turns: LoggedTurn[] = [];
  /** Every turn logged this run, confirmed or not: the prefix an offer seed's turnsHash names. */
  private offerTurns: LoggedTurn[] = [];
  private events: { kind: RunEventKind; tick: number; data?: Record<string, unknown> }[] = [];
  private log: { header?: unknown; tail?: Command[] } = {};
  /** The LOOT FILTER's decisions on uniques, set items and runewords since the last confirmed batch (judged, HOR-8711). */
  private kept: KeptNote[] = [];
  /** Ms paused, loading or on the level-up's cards since the last confirmed batch, and what stops the clock now. */
  private paused = 0;
  private loading = 0;
  private picking = 0;
  private stopped: { kind: StopKind; since: number } | null = null;
  /**
   * The clock's stops since the last turn, as `stop` commands (commands.ts, HOR-7466): the next turn carries them before
   * its own. Kept here, not in Game's act log, as a stop comes where no act's log records too: a loading screen, a page
   * hidden on the way between two acts or before the run's first tick. The run's end carries what's left in its tail.
   */
  private marks: Command[] = [];
  /**
   * The page's guard failures since the run began (HOR-8129, frameGuard.ts): how many, and the first's system, act and
   * tick. A system that throws is skipped on the page alone, never in its replay, which nothing else tells the server:
   * a player's honest iPhone runs parted from their replays, every engine and the art ruled out. Each batch carries the
   * count so far; the server keeps it for the owner (`online:mod -- look`). Never shown to the player, never in what the
   * replay plays.
   */
  private guardFails: GuardFails = { count: 0, first: null };
  /** The pause the server last said a ranked run may still take (ms), and the pause in the batch on its way since. */
  private pauseLeft: number;
  private pauseSent = 0;
  /** When the last batch was confirmed (the silence counts from it) and last sent. */
  private confirmedAt: number;
  private sentAt: number;
  private sending: Promise<void> | null = null;
  /** The batch on its way now, as sent: the page closing sends it again as the run's end (leave). */
  private flight: Record<string, unknown> | null = null;
  /** The page is closing (leave): a batch taken from now goes as the run's end, with keepalive. */
  private leaving = false;
  /**
   * The run's end the game asked for (finish), till a batch carrying it is answered: every batch sent meanwhile carries it,
   * the timer's own retries too. Sent once, an end whose call went unanswered (a lost answer, a dropped line) was dropped,
   * the timer's next batch carried none, and the run stayed open till the server's silence or her next start ended it,
   * unranked, a Hardcore hero locked (HOR-7457).
   */
  /**
   * The run's end as the game asked for it: its checksum and tick, the copy then, and the moves already on that copy that
   * the server hadn't answered (`inCopy`, HOR-7990), taken once (takeEnd).
   */
  private ending: { end: GameEnd; record?: unknown; sum?: number; check?: BatchCheck | null; tick?: number; copy?: Save; inCopy?: ReadonlySet<ActionBody>; copyVersion?: number } | null = null;
  private failures = 0;
  private differs = 0;
  private behinds = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** The next act's seed, once a batch asked for it. */
  private nextSeed: { n: number; seed: number } | null = null;
  /** The seed for the act about to begin (the ticket's for the first, nextAct's after), till it begins (takeSeed). */
  private seedReady: number | null;
  /** Server-stamped pause state over /ws-game: pause_start/pause_end around the game's clock stops. */
  private pauseChain: Promise<void> = Promise.resolve();
  private pauseResume: Promise<void> | null = null;
  private pauseRpc: Promise<void> | null = null;
  private serverPaused = false;
  /** How it ended, once it has: nothing more is sent. */
  over: RunEnded | null = null;
  ranked = true;
  /** What the sync tells this run (the camp's actions mid-run): the sync's while it's this run's. */
  private readonly hook: NonNullable<OnlineSync['run']>;
  /**
   * The world's checksum as the page hid and the run's tick then (`hidden`, HOR-7503): every batch taken at that tick
   * (the hidden page's, one sent again, the closing page's end after it) carries it, not the world after the game's own
   * hide work (its pause, checkpoint and bank), which no tick had. Gone once a tick plays.
   */
  private hid: { tick: number; sum: number; check: BatchCheck | null; at: number } | null = null;
  /**
   * The world's checksum as the first command since the last tick found it, and that tick (`commanded`, HOR-8096): a
   * command waits for the next tick's turn, so a batch of the turns played (a pause's, the hidden page's, a closing
   * page's end) carries none of what came after them, and says the world before them: its replay stands there. Gone once
   * a tick plays; passed over by a batch whose act's tail carries them.
   */
  private before: { tick: number; sum: number; check: BatchCheck | null; at: number } | null = null;
  /** Which of `hid` and `before` was taken first. */
  private moments = 0;
  /** Left for a newer run (abandon): its end no longer touches the copy. */
  private abandoned = false;
  /**
   * The run's end held back once for the moves waiting as it came (HOR-7693): 'held' while the batch before them goes,
   * 'ready' once it's confirmed (the moves go then), 'sent' as the end goes after them. A batch carries the save the moves were made on (sync.ts pendingBase), so an end sent with them still
   * waiting ended the run there: the moves were dropped with the copy, made the server's save, and so was everything the
   * run found after them (gear put on from her bag, a death a few seconds later: the gear, the gold and the items gone).
   */
  private endHeld: 'held' | 'ready' | 'sent' | null = null;

  constructor(ticket: RunTicket, client: OnlineClient, sync: OnlineSync, hooks: RunHooks, clock: Clock = () => Date.now()) {
    this.ticket = ticket;
    this.mode = ticket.mode;
    this.client = client;
    this.sync = sync;
    this.hooks = hooks;
    this.clock = clock;
    this.confirmed = copyOf(sync.save);
    this.confirmedRedrafts = structuredClone(sync.redrafts);
    this.pauseLeft = ticket.pause ?? PAUSE_MOST_MS;
    this.chain = ticket.chain;
    this.act = ticket.act.n;
    this.seedReady = ticket.act.seed;
    // Nothing plays till the run's first tick: the time to it is its loading, marked as every stop is (HOR-7466).
    this.stopped = { kind: 'load', since: clock() };
    this.marks.push({ game: 'stop', args: ['load'] });
    this.confirmedAt = this.sentAt = clock();
    // The camp's actions mid-run (a smith's window) keep the confirmed save in step with the server's.
    this.hook = {
      id: this.ticket.run,
      applied: (actions, applied, envs, serverHash) => {
        const seq = ++this.confirmedSeq;
        let needsSync = false;
        for (const [i, body] of actions.entries()) {
          const at = applied[i];
          if (!at) break;
          const step = { ...body, seed: at.seed, stamp: at.stamp } as ActionBody & { seed: number; stamp: number };
          const prevRedrafts = this.confirmedRedrafts;
          const stepEnv: ActionEnv = { ...this.hooks.actionEnv?.(), ...envs?.[i], redrafts: prevRedrafts };
          const result = apply(this.confirmed, step, stepEnv);
          if (result.ok) {
            this.confirmed = result.save;
            if (result.done.redraft !== undefined && 'cls' in body) {
              this.confirmedRedrafts = redraftsAfter(prevRedrafts, body.cls, result.done.redraft);
            }
          } else {
            diagnostics.note('warn', `online run ${this.ticket.run}: confirmed save action ${body.kind} refused (${result.error})`);
            needsSync = true;
          }
          // The copy as the run ended, taken while this was on its way (HOR-7725: Charsi's wares on Baal's screen, a
          // smith's gamble, then SAVE AND EXIT or a death before the roll's answer): the server applied it in the run,
          // so the end goes on from it too. Left out, the end's changes put back what the roll wrote (her stock, her
          // gamble), which no run may write, and the honest run was refused. But never a move the copy already held
          // as the end was taken (`inCopy`, HOR-7990): a move is on the copy as it's made, so applied again it was made
          // twice. A rank bought at Charsi's and END THE RUN pressed before the buy's answer bought the rank again on the
          // end's copy, past its maximum into extraRanks, which no run may write, and the run's end was refused.
          const end = this.ending?.copy;
          if (end && !this.ending!.inCopy?.has(body)) {
            const after = apply(end, step, stepEnv);
            if (after.ok) this.ending!.copy = after.save;
          }
          // The end's copy holds it now, either way: the version it stands at (HOR-8125, Batch.builtOn).
          if (end) this.ending!.copyVersion = this.sync.held;
        }
        if (needsSync || serverHash) {
          const snapshot = copyOf(this.confirmed);
          let task!: Promise<void>;
          task = (async () => {
            try {
              const mine = await textHash(stableJson(snapshot));
              if (!needsSync && serverHash && mine === serverHash) return;
              diagnostics.note('warn', `online run ${this.ticket.run}: confirmed save drifted (${mine} vs ${serverHash ?? 'none'}); reloading`);
              if (typeof this.client.load !== 'function') return;
              const res = await this.client.load(this.mode, false, this.ticket.run);
              if (res.status === 200 && res.body.save && this.confirmedSeq === seq && !this.over) {
                if (!serverHash || (await textHash(stableJson(res.body.save))) === serverHash) {
                  this.confirmed = copyOf(res.body.save);
                  this.confirmedRedrafts = structuredClone((res.body.redrafts as OpenRedrafts | undefined) ?? {});
                }
              }
            } catch (error) {
              diagnostics.note('warn', `online run ${this.ticket.run}: confirmed save reload failed (${String(error)})`);
            } finally {
              if (this.confirmedSync === task) this.confirmedSync = null;
            }
          })();
          this.confirmedSync = task;
        }
      },
      replaced: (save) => {
        this.confirmed = copyOf(save);
        this.confirmedRedrafts = structuredClone(this.sync.redrafts);
        this.confirmedSeq++;
        // The copy as the run ended is no longer what the server's save goes on from: the end carries the copy as it is.
        if (this.ending) delete this.ending.copy;
      },
      // What waits mid-run goes once the server holds the save it was made on (sync.ts flush): this batch brings it.
      batchNow: () => this.send(),
      behind: (save) => stableJson(save) !== stableJson(this.confirmed),
    };
    sync.run = this.hook;
  }

  /**
   * Asks for a run's ticket: the run starts from the server's save, so a copy that isn't it is brought to it first and
   * asked again. Where the server refuses or can't be reached, `refused` says why (its error, or 'offline'), with the
   * owner's line on a shut server (HOR-7092), and an update's times with the server's (`update`, `now`: shut for it, or
   * refused `update_soon` in its last 2 minutes, HOR-7716).
   */
  static async ticket(
    client: OnlineClient,
    sync: OnlineSync,
    ask: Omit<RunAsk, 'version' | 'hash' | 'key'>,
    wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)),
  ): Promise<RunTicket | { refused: string; cls?: string; line?: { en: string; ko: string }; update?: UpdateNotice; now?: number; retryAfter?: number; why?: string }> {
    // A newer build's save (sync.ts newerSave, HOR-7766): no run starts from this page.
    if (sync.newer) return { refused: 'build_old' };
    // One key for every try of this start, and for the player's next press of the same one where its answer was lost.
    const same = stableJson({ cls: ask.cls, kind: ask.kind, difficulty: ask.difficulty, tier: ask.tier, data: ask.data });
    // Its integrity note (diagnostics.ts integrityNote): what the page already knows of the app's app.asar and outside
    // scripts, for a moderator to read. Never in the start's way, never shown to the player, never refused for.
    const integrity = ask.integrity ?? safeNote();
    const lost = lostAsks.get(sync.mode);
    const key = lost && lost.same === same && Date.now() - lost.at <= KEY_KEPT_MS ? lost.key : askKey();
    lostAsks.delete(sync.mode);
    // Older runs' tails this device still keeps (HOR-8446) go first: never a run still playing, and each frees a hero.
    await sendTailsAside(client, sync.mode);
    let again = 0;
    for (let tries = 0; tries < 3; tries++) {
      // Every move waiting goes first: the server's save is the copy's.
      for (let i = 0; i < 8 && sync.busy; i++) await sync.flush();
      const hash = await textHash(stableJson(sync.save));
      const answer = await client.runStart(sync.mode, { ...ask, integrity, version: sync.version, hash, key });
      if (answer.status === 200) return answer.body as RunTicket;
      if (answer.status === null && again < TICKET_AGAIN_AFTER.length) {
        // Its answer lost (or the call): asked again with the same key, which the server answers with the run it opened.
        await wait(TICKET_AGAIN_AFTER[again++]);
        tries--;
        continue;
      }
      if (answer.status === null) lostAsks.set(sync.mode, { key, same, at: Date.now() });
      if (answer.status === 409 && answer.body.error === 'differs' && answer.body.save) {
        sync.replace(answer.body.save as unknown as Save, answer.body.version ?? sync.version, 'differs');
        continue;
      }
      // Her hero waits for a tail this device still keeps (a run given up on mid-run, its end never heard: HOR-7484): it
      // goes now, not at the next page's open, and its replay frees her.
      if (answer.status === 423) await sendKeptTail(client, sync.mode);
      return {
        refused: answer.status === null ? 'offline' : (answer.body.error ?? String(answer.status)),
        ...(answer.body.cls && { cls: answer.body.cls }),
        ...(answer.body.line && { line: answer.body.line }),
        ...(answer.body.update && { update: answer.body.update, now: answer.body.now }),
        // Too many short runs (HOR-7772): the seconds till one may start, for the line the camp shows.
        ...(typeof answer.body.retryAfter === 'number' && { retryAfter: answer.body.retryAfter }),
        // No simulation for the page's game data (HOR-7941): the player's own files extracted otherwise than the hosted ones.
        ...(typeof answer.body.why === 'string' && { why: answer.body.why }),
      };
    }
    return { refused: 'differs' };
  }

  /** The run's batches begin: the timer that sends them, and keeps a Hardcore tail on the device. */
  begin() {
    if (this.timer || this.over) return;
    this.timer = setInterval(() => this.second(), 1000);
    // Counted for the page's session (HOR-8849, pageSession.ts), which each act's header carries.
    noteRunBegan();
    if (this.stopped) this.queuePauseStart(this.stopped.kind);
    try {
      storage()?.setItem(RUN_KEY(this.mode), this.ticket.run);
    } catch {
      // No storage: a page opening again ends the run only once it has fallen silent.
    }
    // A tail an older run left on the device (HOR-8446) is moved aside as this run keeps its own, and sent now: the hero
    // it locks is freed once its replay is done, not at the next page.
    if (this.mode === 'hardcore') {
      this.keepTail();
      void sendTailsAside(this.client, this.mode).catch(() => undefined);
    }
  }

  /**
   * Before a newer start (Game.ts withTicket): what's in flight answered, and the end the game asked for (a death, a
   * win, SAVE AND EXIT) sent again where its call went unanswered, a few times, till it's answered (HOR-7703). Only
   * the call in flight was waited for: NEXT TIER, PLAY AGAIN or CONTINUE pressed between two tries left the run
   * (abandon), the server ended it on its last batch, and the copy, made that save by the next ticket, lost what the
   * run found since (a tier's clear, a death's gold and items). Still unanswered, the start leaves it as before.
   */
  async settle(wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))): Promise<void> {
    await this.sending;
    for (const ms of END_AGAIN_AFTER) {
      if (this.over || !this.ending) return;
      await this.send(this.ending);
      if (this.over) return;
      await wait(ms);
    }
  }

  /**
   * A newer run starts while this one's last batch still has no answer: its tail (Hardcore) or its end goes now, and
   * nothing of it touches the copy again. The server ends it as the newer one starts, at the latest.
   */
  async abandon() {
    if (this.over) return;
    this.abandoned = true;
    if (this.mode === 'hardcore') await this.sendTail();
    else await this.client.runEnd(this.mode, this.ticket.run);
    this.close({ reason: 'reload', ranked: false }, false);
  }

  /** The Hardcore tail, the turns the server hasn't confirmed, sent now; kept on the device where it didn't arrive. */
  private async sendTail() {
    this.keepTail();
    const answer = await sendTail(this.client, this.mode, this.storedTail());
    // Kept on the device unless the server took it or answered for the run (HOR-7484): the next page sends it.
    if (answer.status === 200 || answer.status === 404 || answer.status === 409 || answer.status === 400) dropTail(this.mode, this.ticket.run);
  }

  private storedTail(): StoredTail {
    return {
      run: this.ticket.run,
      act: this.act,
      from: this.ticks,
      count: this.turns.length,
      turns: encodeTurns(this.turns),
      log: this.log.header || this.log.tail ? JSON.stringify(this.log) : null,
    };
  }

  private second() {
    if (this.over) return;
    if (this.mode === 'hardcore') this.keepTail();
    if (this.stopped) return;
    if (!this.sending && this.clock() - this.sentAt >= this.ticket.every) void this.send();
  }

  // ——— What the game tells it ———

  /** A tick about to step, with its turn and the commands before it (Game.update, as the act's log takes it). */
  turn(intent: Intent, commands: readonly Command[] = []) {
    if (this.over) return;
    // Played on: the world is no longer as the page hid, nor as the commands since the last tick found it.
    this.hid = null;
    this.before = null;
    const all = this.marks.length ? [...this.marks.splice(0), ...commands] : commands;
    const turn = all.length ? { intent, commands: [...all] } : { intent };
    this.turns.push(turn);
    this.offerTurns.push(turn);
  }

  /**
   * Asks the server for an offer seed at the run's current turn count (the prefix hash the replay validates). Pending
   * turns are flushed first so the tick and hash cover only server-committed turns. Null when the run is over or no
   * /ws-game client exists (offline); a persistent transport failure throws so the caller retries instead of rolling
   * an unseeded offer.
   */
  async requestOfferSeed(): Promise<number | null> {
    if (this.over) return null;
    await this.pauseChain.catch(() => undefined);
    const wasPaused = this.serverPaused;
    if (wasPaused) await this.releasePause();
    try {
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (this.over) return null;
        try {
          for (let flush = 0; flush < 4 && !this.over && this.ticks < this.offerTurns.length; flush++) {
            await this.send();
          }
          if (this.over) return null;
          if (this.ticks < this.offerTurns.length) {
            throw Object.assign(new Error('ws_timeout'), { code: 'ws_timeout' });
          }
          const prefix = this.offerTurns.slice(0, this.ticks);
          const hash = await turnsHashOf(prefix);
          const seed = await requestWsOfferSeed({ runId: this.ticket.run, tick: prefix.length, turnsHash: hash });
          if (seed === null) return null;
          return seed;
        } catch (err) {
          lastError = err;
          if (wsErrorCode(err, '') === 'run_paused' && attempt < 2) {
            this.serverPaused = true;
            await this.releasePause();
            continue;
          }
          if (!isTransientWsError(err) || attempt === 2) break;
        }
      }
      if (lastError instanceof Error) throw lastError;
      throw Object.assign(new Error('offer_seed_failed'), { code: 'offer_seed_failed' });
    } finally {
      if (wasPaused && !this.over) await this.reacquirePause();
    }
  }

  /**
   * A mark no act's log took (HOR-8421, Game.ts seedSettled: a roll's wait over between two acts): carried as the clock's
   * stops are, before the next turn's commands, or in the run's end's tail.
   */
  mark(command: Command) {
    if (!this.over) this.marks.push(command);
  }

  /**
   * A command logged since the last tick (Game.ts logCommand, before it does anything): the first takes the world as it
   * stands, which the batches of the turns played say (`before`, HOR-8096).
   */
  commanded() {
    if (this.over) return;
    const tick = this.ticks + this.turns.length;
    if (this.before?.tick === tick) return;
    this.before = { tick, sum: this.sum() >>> 0, check: this.check(), at: ++this.moments };
  }

  /**
   * The world a batch (or an end) at `tick` says: the page as it hid, or as the first command since the last tick found
   * it, whichever came first, for one whose act's tail doesn't carry those commands (`tailed`); else null, the world now.
   */
  private standing(tick: number, tailed: boolean) {
    const hid = this.hid?.tick === tick ? this.hid : null;
    const before = !tailed && this.before?.tick === tick ? this.before : null;
    return hid && before ? (hid.at < before.at ? hid : before) : (hid ?? before);
  }

  /** The act's log began (Game.beginActLog): its header, without the save the server already keeps, goes with the next batch. */
  actHeader(header: unknown) {
    // A new log, never the one a batch on its way carries (HOR-7090): its answer clears that one.
    this.log = { ...this.log, header };
  }

  /**
   * The act's log ended: the commands after its last tick go with the next batch. Only this run's own (`run`, the log's
   * header's online run, HOR-7676): a run the server ended mid-run left its act's log open, and the next run's start
   * ended it, its last commands (a hireling's gear moved as the end came) sent as the new run's first act's. Its replay
   * played moves that run never made, and refused the honest run.
   */
  actTail(commands: readonly Command[], run?: string) {
    if (run !== undefined && run !== this.ticket.run) return;
    if (commands.length) this.log = { ...this.log, tail: [...commands] };
  }

  /**
   * A LOOT FILTER decision on a unique, a set item or a runeword (HOR-8711, Game.ts loot): the item, the Uniques tab's
   * copy IN MY COLLECTION or RUNEWORDS measured it against (null: none kept) and what the filter did. Kept in the batch's
   * log for a moderator to read beside a gold-only refusal; no replay reads it and no checksum holds it.
   */
  judged(item: { id: string; name: string }, kept: string | null, action: string) {
    // A run whose batches can't go keeps its first ones, as many as a long act makes, not every one.
    if (this.over || this.kept.length >= KEPT_MOST) return;
    this.kept.push([this.ticks + this.turns.length, item.id, item.name, kept, action]);
  }

  /**
   * The world's checksum (checksum.ts `all`) after every TRAIL_EVERY-th tick of the act (Game.ts update, HOR-8849): it
   * goes in the log's `diag` of the batch that carries the tick (`trail`), and the box's replay names the first stretch
   * where its world parted from it. Read alone: it proves nothing and refuses nothing.
   */
  trailed(sum: () => number) {
    if (this.over || this.trail.length >= TRAIL_KEPT) return;
    this.trail.push([this.ticks + this.turns.length, sum() >>> 0]);
  }

  /**
   * The world's checksum by part (checksum.ts partsOf) at the act's start (`actTick` 0, before its first tick) and after
   * every STEP_EVERY-th tick of it up to STEP_UPTO (Game.ts update, HOR-9268): it goes in the log's `diag` of the batch
   * that carries the tick (`steps`), and the box's replay names the first part and step where its world parted from it.
   * Read alone: it proves nothing and refuses nothing.
   */
  stepSums(actTick: number, parts: () => readonly number[]) {
    if (this.over || this.steps.length >= STEPS_KEPT) return;
    const tick = this.ticks + this.turns.length;
    const step: StepTaken = [actTick === 0 ? tick + 1 : tick, tick, stepHex(parts())];
    // Read again at the same tick (an act that ended before its first tick, the next begun there): the later one stands.
    const last = this.steps.at(-1);
    if (last && last[0] === step[0] && last[1] === tick) this.steps[this.steps.length - 1] = step;
    else this.steps.push(step);
  }

  /**
   * Something the server hears of: a death, a boss's fall and a win go at once; a level and a Horadric Codex dropped
   * (HOR-7684: the run's Codex, which its batches may read before any save of the server's holds it) with the next batch.
   * `now` false keeps any with the next batch: a Hardcore death's place in The Siege (HOR-8621, Game.dieForGood) rides on
   * the end's batch that `finish` sends right after it.
   */
  event(kind: RunEventKind, data?: Record<string, unknown>, now = kind !== 'level' && kind !== 'codex') {
    if (this.over) return;
    this.events.push({ kind, tick: this.ticks + this.turns.length, ...(data && { data }) });
    if (now) void this.send();
  }

  private wsRun(): any {
    return (globalThis as { d2app?: { wsRun?: unknown } }).d2app?.wsRun ?? null;
  }

  private pauseReason(kind: StopKind): 'menu' | 'hidden' | 'panel' {
    if (this.hid) return 'hidden';
    return kind === 'pause' ? 'menu' : 'panel';
  }

  private async runPauseRpc(fn: () => Promise<void>) {
    const rpc = fn();
    this.pauseRpc = rpc;
    try {
      await rpc;
    } finally {
      if (this.pauseRpc === rpc) this.pauseRpc = null;
    }
  }

  private async sendPauseEnd(ws: any) {
    await this.runPauseRpc(async () => {
      try {
        await ws.pauseEnd(this.ticket.run);
        this.serverPaused = false;
      } catch (err) {
        const code = wsErrorCode(err, '');
        if (code === 'run_closed' || code === 'no_run') this.serverPaused = false;
        // On transient WS failure, keep serverPaused = true so the next advancing batch retries pause_end.
      }
    });
  }

  private queuePauseStart(kind: StopKind) {
    const ws = this.wsRun();
    if (!ws || typeof ws.pauseStart !== 'function') return;
    const reason = this.pauseReason(kind);
    const flush = this.send({ keepalive: this.hid !== null });
    this.pauseChain = this.pauseChain.then(async () => {
      await flush.catch(() => undefined);
      if (this.over || !this.stopped) return;
      await this.runPauseRpc(async () => {
        try {
          await ws.pauseStart(reason, this.ticket.run);
          this.serverPaused = true;
        } catch { /* a refused pause leaves the server clock running */ }
      });
    }).catch(() => undefined);
  }

  private queuePauseEnd() {
    const ws = this.wsRun();
    if (!ws || typeof ws.pauseEnd !== 'function') return;
    const next = this.pauseChain.then(async () => {
      if (!this.serverPaused) return;
      await this.sendPauseEnd(ws);
    }).catch(() => undefined);
    this.pauseChain = next;
    this.pauseResume = next;
  }

  private async releasePause() {
    if (this.pauseRpc) await this.pauseRpc;
    if (!this.serverPaused) return;
    const ws = this.wsRun();
    if (ws && typeof ws.pauseEnd === 'function') {
      await this.sendPauseEnd(ws);
    } else {
      this.serverPaused = false;
    }
  }

  private async reacquirePause() {
    const ws = this.wsRun();
    if (!ws || typeof ws.pauseStart !== 'function') return;
    const kind = this.stopped?.kind;
    if (!kind) return;
    await this.runPauseRpc(async () => {
      try {
        await ws.pauseStart(this.pauseReason(kind), this.ticket.run);
        this.serverPaused = true;
      } catch { /* best-effort */ }
    });
  }

  /**
   * The run's clock stops or goes on (null): a pause ('pause': the Esc menu, a hidden page, the character screen), a
   * loading screen ('load'), or the level-up's cards ('pick', apart from the pauses: decision 8).
   */
  stop(kind: StopKind | null) {
    if ((this.stopped?.kind ?? null) === kind) return;
    // Into the turns at its tick (HOR-7466): each stretch, and each change of kind in one, goes before the next turn's
    // commands, so the server credits a batch's stop time only where its turns show the run stood.
    if (kind && !this.over) this.marks.push({ game: 'stop', args: [kind] });
    const now = this.clock();
    const wasStopped = !!this.stopped;
    if (this.stopped) {
      const ms = now - this.stopped.since;
      if (this.stopped.kind === 'load') this.loading += ms;
      else if (this.stopped.kind === 'pick') this.picking += ms;
      else this.paused += ms;
    }
    this.stopped = kind ? { kind, since: now } : null;
    if (!this.over) {
      if (!wasStopped && kind) this.queuePauseStart(kind);
      else if (wasStopped && !kind) this.queuePauseEnd();
    }
  }

  /** The time stopped so far, the stretch under way counted up to now. */
  private stoppedNow() {
    const now = this.clock();
    const open = this.stopped ? now - this.stopped.since : 0;
    if (this.stopped) this.stopped.since = now;
    const paused = this.paused + (this.stopped?.kind === 'pause' ? open : 0);
    const loading = this.loading + (this.stopped?.kind === 'load' ? open : 0);
    const picking = this.picking + (this.stopped?.kind === 'pick' ? open : 0);
    this.paused = this.loading = this.picking = 0;
    return { paused, loading, picking };
  }

  /**
   * The pause this run may still take and rank (ms), for the Esc menu (the owner's decision 8): what the server said as
   * of its last batch, less the pauses since (the one under way to now). The level-up's cards aren't counted.
   */
  pauseLeftMs(): number {
    const open = this.stopped?.kind === 'pause' ? this.clock() - this.stopped.since : 0;
    return Math.max(0, this.pauseLeft - this.pauseSent - this.paused - open);
  }

  /**
   * When the server ends the run by its silence if nothing gets through (ms, this device's clock): the last confirmed
   * batch and the ticket's silence, from the first batch left unanswered; null while the batches get through, or once
   * the run is over (the owner's decision 7: the lost connection's countdown).
   */
  cutOffAt(): number | null {
    if (this.over || this.failures === 0) return null;
    return this.confirmedAt + this.silence();
  }

  /** Online play shut, as the last batch's answer said (HOR-7716). */
  private held = false;
  /**
   * When the update the last batch's answer warned of starts, on this run's clock (the server's time turned into it), or
   * null with none (HOR-8688). Online shuts for it then, and the line may go down before any batch hears the shut: a
   * Hardcore page heard the warning, never the shut, gave up at the ticket's 90 s silence while the server held its run,
   * and locked its hero over our own update.
   */
  private updateAt: number | null = null;
  /**
   * The server answered since the last confirmed batch, with an error of its own (a 5xx: D1 or R2 failing, HOR-7725):
   * its outage, not this line's, and it ends no run by its silence while it lasts (online/src/account.ts serverFault).
   */
  private serverFailing = false;

  /**
   * How long the run waits for an answer: the ticket's silence, or HELD_SILENCE_MS while online is shut, once the update
   * it was warned of is due, or while the server answers with its own errors.
   */
  private silence() {
    const due = this.updateAt !== null && this.clock() >= this.updateAt;
    return this.held || due || this.serverFailing ? Math.max(HELD_SILENCE_MS, this.ticket.silence) : this.ticket.silence;
  }

  // ——— The batches ———

  /** Sends what's waiting now; resolves once it's answered or given up on for now. */
  send(extra: { next?: boolean; end?: GameEnd; keepalive?: boolean; record?: unknown } = {}): Promise<void> {
    // A newer build's save met mid-run (HOR-7766): no batch goes from this page, whose copy can't hold what it doesn't know.
    if (this.sync.newer) return Promise.resolve();
    if (this.over) return Promise.resolve();
    if (this.sending) {
      // One at a time: what's asked meanwhile goes as soon as this one is answered.
      return this.sending.then(() => (extra.next || extra.end ? this.send(extra) : undefined));
    }
    const sending = this.sync
      .exclusive(() => this.post(extra))
      .finally(() => {
        this.sending = null;
      })
      // The moves that waited for this batch (sync.ts pendingBase) go now, before it's said to be done; it's no longer in
      // flight, so a batch they wait for is a new one.
      .then(() => (this.sync.busy ? this.sync.flush() : undefined))
      // The run's end, held back for them (HOR-7693), goes after them with everything since.
      .then(() => {
        if (this.endHeld !== 'ready' || this.over || !this.ending) return;
        this.endHeld = 'sent';
        return this.send(this.ending);
      });
    this.sending = sending;
    return sending;
  }

  private async post(extra: { next?: boolean; end?: GameEnd; keepalive?: boolean; record?: unknown }): Promise<void> {
    // What the batch says is taken in one moment, between two frames (HOR-7090): its turns, the save's copy and the
    // world's checksum, which the server's replay sets against the world after those turns. A death or a boss's fall
    // asks for its batch from inside a tick: the frame's ticks end first. Taken after the copy's hash instead, the
    // checksum was some frames later than the turns, and an honest run's replay parted from it.
    await Promise.resolve();
    if (this.confirmedSync) await this.confirmedSync;
    if (this.pauseResume) await this.pauseResume;
    if (this.pauseRpc) await this.pauseRpc;
    // An end goes with the turns up to the world its checksum was taken from (takeEnd), however late it's sent.
    const count = this.ending?.tick !== undefined ? Math.max(0, Math.min(this.turns.length, this.ending.tick - this.ticks)) : this.turns.length;
    const advancesRun = count > 0 || !!extra.end || !!this.ending || this.leaving || !!extra.next;
    if (this.serverPaused && advancesRun) await this.releasePause();
    const sent = this.turns.slice(0, count);
    const events = this.events.slice();
    const log = this.log;
    const stopped = this.stoppedNow();
    // While moves or a roll wait (sync.ts pendingBase), the save they were made on: they go once the server holds it.
    const before = this.sync.pendingBase();
    // The run's end carries the copy as it ended (takeEnd, HOR-7693), never the camp's own writes after: an end held for
    // the moves waiting goes once she stands in the camp, which writes its seen notes (the Dark Wanderer's) on the copy,
    // and a run may write none of them.
    const copy = copyOf(before ?? this.ending?.copy ?? this.sync.save);
    // The save version that copy was taken at (HOR-8125): a camp action the server applied after it is one the copy
    // doesn't hold, and the server keeps the item it changed as it holds it (runPatch.ts keepActed), so a copy taken
    // before Larzuk's Essence was spent never writes the stack back.
    const builtOn = before ? this.sync.pendingVersion() : this.ending?.copy ? (this.ending.copyVersion ?? this.sync.held) : this.sync.held;
    // An end's checksum is the world's as its first try was taken: a try sent again after SAVE AND EXIT took the camp's
    // world, which no replay of the run reaches, and refused the run (HOR-7457).
    // A page hidden at this very tick: the world as it hid (`hid`, HOR-7503), before the game's own work as it hides.
    // Commands since the last tick a batch doesn't carry (they wait for the next turn, HOR-8096): the world before them,
    // unless its act's tail carries them.
    const hid = this.standing(this.ticks + count, !!log.tail?.length);
    // Once a batch carries them in the tail, the world before them is no batch's any more (HOR-8254): a batch after it at
    // the same tick (the next act's, as CONTINUE TO NIGHTMARE's fade ends) said it, the floor not yet swept, and the
    // replay, past the press for the batch before, could never meet it.
    if (log.tail?.length) this.before = null;
    const now = hid ? hid.sum : this.sum() >>> 0;
    // Its parts and numbers in the same moment (HOR-8070).
    const nowCheck = hid ? hid.check : this.check();
    if (this.ending && this.ending.sum === undefined) {
      this.ending.sum = now;
      this.ending.check = nowCheck;
    }
    const sum = this.ending ? this.ending.sum! : now;
    const check = this.ending ? (this.ending.check ?? null) : nowCheck;
    // A camp call's answer still lost (sync.ts unsure, HOR-7487): the server may hold its moves or not, and a batch now
    // would move its version on, so the call could no longer be told apart. Kept, its stop time with it, and sent once
    // it's settled (send's flush sends the call again at once); but a page closing sends its last batch all the same, as
    // nothing after it is left to keep. Taken after the checksum: a run's end keeps the one its first try took.
    if (this.sync.unsettled && !this.leaving && !extra.keepalive) {
      this.paused += stopped.paused;
      this.loading += stopped.loading;
      this.picking += stopped.picking;
      return this.unanswered();
    }
    // Whole ms, never more than was measured (HOR-7901): rounded up, a batch's claims could pass by a fraction the time its
    // window stood, and the server credits no more than that. The fraction goes with the next batch.
    const claims = { paused: Math.floor(stopped.paused), loading: Math.floor(stopped.loading), picking: Math.floor(stopped.picking) };
    const [base, hash] = await Promise.all([textHash(stableJson(this.confirmed)), textHash(stableJson(copy))]);
    const keepalive = extra.keepalive || this.leaving;
    // The page closed while this batch was being taken (leave): it goes as the run's end, outliving the page.
    const asked = extra.end ?? this.ending?.end ?? (this.leaving ? 'left' : undefined);
    // Moves waiting as the run ends (HOR-7693): this batch brings the server to the save they were made on, without the
    // end, they go after it, and the end follows with everything since (send). Once only: where they can't go, the end
    // goes as before. A closing page's can't wait, nor a Hardcore death: she's buried with what she wore, and a death held
    // back could be closed on and end `left`, which locks no one (leave).
    if (asked && before && !keepalive && this.endHeld === null && !(asked === 'death' && this.mode === 'hardcore')) this.endHeld = 'held';
    const end = this.endHeld === 'held' && !keepalive ? undefined : asked;
    const record = end ? (extra.record ?? this.ending?.record) : undefined;
    // The run's end: the clock's stops after its last turn go in its act's tail (HOR-7466).
    const tailed = end && this.marks.length ? { ...log, tail: [...(log.tail ?? []), ...this.marks] } : log;
    // The act as the page plays it (HOR-8849), about 120 characters, and the world's checksums in the batch's ticks (its
    // trail, about 25 numbers a long batch's), then the filter's decisions beside them (HOR-8711), as many as the log's
    // room takes.
    const act = fitDiag(this.diag(), JSON.stringify(tailed).length);
    const trail = trailFor(this.trail, this.ticks, this.ticks + count);
    // And the act's opening steps (HOR-9268), about 1.2 KB on the act's first batch, where the log has room for them: a
    // diagnosis never costs a batch the server would refuse as too long.
    const opening = stepsFor(this.steps, this.ticks, this.ticks + count);
    const traced = act || trail ? { ...act, ...(trail && { trail }) } : null;
    const steps = opening && JSON.stringify(tailed).length + JSON.stringify({ ...traced, steps: opening }).length + 10 <= LOG_ROOM ? opening : null;
    const diag = traced || steps ? { ...traced, ...(steps && { steps }) } : null;
    const { log: sentLog, notes: keptSent } = withKept<typeof tailed & { diag?: Partial<ActDiag> & { trail?: Trail; steps?: StepTrail } }>(diag ? { ...tailed, diag } : tailed, this.kept);
    const body = {
      run: this.ticket.run,
      n: this.n + 1,
      prev: this.chain,
      ticks: this.ticks + count,
      count,
      act: this.act,
      turns: encodeTurns(sent),
      log: sentLog.header || sentLog.tail || sentLog.kept || sentLog.diag ? JSON.stringify(sentLog) : null,
      sum,
      ...(check && { check }),
      ...claims,
      events,
      // Its empty lists and records too, where the run may write (HOR-7458).
      patch: { base, ops: diffSave(this.confirmed, copy, this.ticket.cls) },
      hash,
      builtOn,
      // What failed on the page so far (HOR-8129), where anything did: a page before it sends none.
      ...(this.guardFails.count > 0 && { guardFails: { count: this.guardFails.count, first: this.guardFails.first } }),
      ...(extra.next && { next: true }),
      ...(end && { end }),
      // A Terror tier's win carries its record for the online boards (HOR-7091, the server's boardRecord.ts).
      ...(end === 'won' && record !== undefined && { record }),
    };
    this.sentAt = this.clock();
    this.flight = body;
    this.pauseSent = stopped.paused;
    const answer = await this.client.runBatch(this.mode, body, keepalive).finally(() => {
      if (this.flight === body) this.flight = null;
      this.pauseSent = 0;
    });
    const a = answer.body as BatchAnswer & RunTrouble & { error?: string };
    if (answer.status === 200) {
      this.failures = this.differs = this.behinds = 0;
      this.hooks.trouble(false);
      this.held = a.notice?.shut === true;
      const update = a.notice?.update;
      this.updateAt = update && typeof a.notice?.now === 'number' ? this.clock() + (update.at - a.notice.now) : null;
      this.serverFailing = false;
      this.hooks.notice?.(a.notice ?? null);
      this.n = a.n;
      this.chain = a.chain;
      this.ticks = a.ticks;
      this.trail = this.trail.filter(([tick]) => tick > this.ticks);
      this.steps = this.steps.filter(([owner]) => owner > this.ticks);
      // Said once, as the run stops ranking (HOR-9459): the server names the rule on every answer since.
      if (this.ranked && !a.ranked && a.unranked) this.hooks.unranked?.(a.unranked);
      this.ranked = a.ranked;
      if (typeof a.pauseLeft === 'number') this.pauseLeft = a.pauseLeft;
      this.confirmed = copy;
      this.confirmedSeq++;
      this.confirmedAt = this.clock();
      if (this.endHeld === 'held') this.endHeld = 'ready';
      this.turns.splice(0, count);
      this.events.splice(0, events.length);
      this.kept.splice(0, keptSent);
      this.paused += stopped.paused - claims.paused;
      this.loading += stopped.loading - claims.loading;
      this.picking += stopped.picking - claims.picking;
      // What it carried is the server's now; what came while it was on its way (the act's header, as a slow device's act
      // began with a batch unanswered: lost, the replay found no header and refused the run) goes with the next.
      this.log = {
        ...(this.log.header !== log.header && { header: this.log.header }),
        ...(this.log.tail !== log.tail && { tail: this.log.tail }),
      };
      this.sync.version = this.sync.held = Math.max(this.sync.version, a.version);
      if (a.next) {
        this.nextSeed = a.next;
        this.act = a.next.n;
      }
      if (a.ended) return this.finished(a.ended, a.save, a.version);
      // The server changed the save past the batch (a Hardcore death it buried): the copy becomes its save.
      if (a.save) this.adopt(a.save, a.version);
      if (this.mode === 'hardcore') this.keepTail();
      return;
    }
    // Put back what was taken for this batch: the time stopped counts with the next.
    this.paused += stopped.paused;
    this.loading += stopped.loading;
    this.picking += stopped.picking;
    if (answer.status === 409 && a.error === 'run_over' && a.ended) {
      // Ended by another page or device starting (a reload's end) with her last seconds unheard: they're here, sent.
      if (a.ended.locked && this.mode === 'hardcore') await this.sendTail();
      return this.finished(a.ended, a.save, a.version);
    }
    if (answer.status === 409 && a.error === 'behind') {
      // Behind and behind again (HOR-7484): the server holds the run further than this page ever played (another copy
      // of it plays on), and it was sent again at once, forever, each answer the save whole. Past a few, it waits as
      // for no answer, later each time.
      if (++this.behinds > BEHIND_MOST) {
        this.behinds = 0;
        return this.unanswered();
      }
      // The server confirmed more than the game heard (an answer lost on the way): from where it stands.
      const ahead = Math.max(0, Math.min(this.turns.length, (a as { ticks?: number }).ticks! - this.ticks));
      this.turns.splice(0, ahead);
      this.ticks += ahead;
      this.events = this.events.filter((e) => e.tick >= this.ticks);
      this.trail = this.trail.filter(([tick]) => tick > this.ticks);
      this.steps = this.steps.filter(([owner]) => owner > this.ticks);
      this.n = (a as { n?: number }).n ?? this.n;
      this.chain = (a as { chain?: string }).chain ?? this.chain;
      if (a.act && a.act.n > this.act) {
        this.nextSeed = a.act;
        this.act = a.act.n;
      }
      if (a.save) {
        this.confirmed = copyOf(a.save);
        this.confirmedSeq++;
      }
      if (a.version !== undefined) this.sync.version = a.version;
      return this.post(extra);
    }
    if (answer.status === 409 && a.error === 'differs' && a.save && ++this.differs < DIFFERS_MOST) {
      // The changes are made again from the server's save as it stands.
      this.confirmed = copyOf(a.save);
      this.confirmedSeq++;
      if (a.version !== undefined) this.sync.version = a.version;
      return this.post(extra);
    }
    if (answer.status === 400 && a.error === 'run_paused') {
      this.serverPaused = true;
      await this.releasePause();
      return this.unanswered();
    }
    if (answer.status !== null && answer.status >= 500) this.serverFailing = true;
    if (answer.status === null || answer.status >= 500) return this.unanswered();
    // Refused for good (a bad batch, a session gone): the run gives up; the server ends it by its silence.
    return this.giveUp(a.error ?? String(answer.status));
  }

  /** No answer: kept, and sent again later; past the silence, the server has ended the run. */
  private unanswered() {
    this.failures++;
    if (this.mode === 'hardcore') this.keepTail();
    if (this.failures === TRIES_TOLD) this.hooks.trouble(true);
    if (this.clock() - this.confirmedAt > this.silence()) return this.lost();
    // Sent again soon, each try a little later; the timer sends anyway once `every` has passed.
    this.sentAt = this.clock() - this.ticket.every + Math.min(15_000, 1000 * 2 ** this.failures);
  }

  /** The silence has passed: the run is over on the server. Its save comes as the server can be reached again. */
  private lost() {
    // Its last seconds, every turn the server never heard, stay on the device for the next page to send.
    if (this.mode === 'hardcore') this.keepTail();
    this.close({ reason: 'silence', ranked: false, ...(this.mode === 'hardcore' && { locked: true }) }, false);
    void this.reloadWhenAble();
  }

  private giveUp(why = 'refused') {
    // The server refused a call (a session gone, a body too big): it never said the run ended, so its alarm ends it by
    // its silence and a Hardcore hero waits for her tail, which stays on the device for the next page (HOR-7484).
    diagnostics.note('warn', `online run ${this.ticket.run}: batch refused (${why})`);
    if (this.mode === 'hardcore') this.keepTail();
    this.close({ reason: 'refused', ranked: false }, false);
    void this.reloadWhenAble();
  }

  /** The server's save into the copy, tried again, later each time, until it's read. */
  private async reloadWhenAble() {
    for (let tries = 0; tries < 30; tries++) {
      const answer = await this.client.load(this.mode);
      if (answer.status === 200 && answer.body.save) return this.sync.replace(answer.body.save as unknown as Save, answer.body.version, 'run');
      if (answer.status !== null && answer.status < 500) return;
      await new Promise((done) => setTimeout(done, Math.min(15_000, 500 * 2 ** tries)));
    }
  }

  /** The run is over: the copy is the server's save, the tail kept no more. */
  private finished(ended: RunEnded, save: Record<string, unknown> | undefined, version: number | undefined) {
    this.close(ended, true);
    if (this.abandoned) return;
    // The moves made since the end was taken (Charsi's from the death screen, the camp) made again on it (HOR-7705).
    if (save) this.sync.replace(save as unknown as Save, version ?? this.sync.version, 'run', true);
    else void this.reloadWhenAble();
  }

  /** `answered`: the server said how the run ended, so a Hardcore tail kept is its to want or not. */
  private close(ended: RunEnded, answered: boolean) {
    if (this.over) return;
    this.over = ended;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.sync.run === this.hook) this.sync.run = null;
    try {
      const store = storage();
      if (store?.getItem(RUN_KEY(this.mode)) === this.ticket.run) store.removeItem(RUN_KEY(this.mode));
    } catch {
      // Nothing kept.
    }
    // A Hardcore tail is the device's to send where the run ended without the server knowing its last seconds: dropped
    // only once the server answered for the run and holds her unlocked (HOR-7484: a 4xx mid-run dropped it, the server's
    // silence then locked her, and nothing could free her but LAY TO REST). A tail it took drops itself (sendTail).
    if (this.mode !== 'hardcore' || (answered && !ended.locked)) dropTail(this.mode, this.ticket.run);
    if (!this.abandoned) this.hooks.ended(ended);
  }

  /** The server's save, as the copy and the confirmed base. */
  private adopt(save: Record<string, unknown>, version: number) {
    this.confirmed = copyOf(save);
    this.confirmedRedrafts = structuredClone(this.sync.redrafts);
    this.confirmedSeq++;
    this.sync.replace(save as unknown as Save, version, 'run');
  }

  /**
   * An act begins (Game.travel): what the run did up to its portal is sent and checked, and the act's seed comes back.
   * Null where the run is over or the server can't give it: the run can't go on.
   */
  async nextAct(): Promise<number | null> {
    for (let tries = 0; !this.over && tries < 40; tries++) {
      await this.send({ next: true });
      const seed = this.nextSeed;
      if (seed) {
        this.nextSeed = null;
        this.seedReady = seed.seed;
        return seed.seed;
      }
      if (this.over) return null;
      // No answer yet: tried again, within the silence (held while online is shut or its update due, as a batch's).
      if (this.clock() - this.confirmedAt > this.silence()) {
        this.lost();
        return null;
      }
      await new Promise((done) => setTimeout(done, Math.min(5000, 500 * (tries + 1))));
    }
    return null;
  }

  /** The act beginning takes its seed (Game.enterAct, SimRandom.actBegan): the server's, once. */
  takeSeed(): number | null {
    const seed = this.seedReady;
    this.seedReady = null;
    return seed;
  }

  /**
   * The game ends the run (a death, a win, Save and Exit): its last batch, at once; a Terror tier's win with its record
   * for the boards (HOR-7091).
   */
  finish(end: GameEnd, record?: unknown): Promise<void> {
    if (!this.ending) {
      const ending = (this.ending = { end, ...(record !== undefined && { record }) });
      // Its checksum as the game ends the run, once the tick it's asked from is done (a death's, a fall's), before
      // anything else may run (HOR-7630): sent behind a batch still in flight or a camp call (sync.ts exclusive), it was
      // taken once that was answered, from the camp's world SAVE AND EXIT had gone on to, and the honest run was refused.
      void Promise.resolve().then(() => this.takeEnd(ending));
    }
    return this.send(this.ending);
  }

  /** The end's checksum and the tick it stands at, taken once (finish): the world as the game ended the run. */
  private takeEnd(ending: NonNullable<OnlineRun['ending']>) {
    if (ending.sum !== undefined || this.over) return;
    const tick = this.ticks + this.turns.length;
    // A page hidden at this very tick: the world as it hid (`hid`, HOR-7503); or the commands since its last tick not in
    // its act's tail: the world before them (HOR-8096).
    const stood = this.standing(tick, !!this.log.tail?.length);
    ending.sum = stood ? stood.sum : this.sum() >>> 0;
    ending.check = stood ? stood.check : this.check(true);
    ending.tick = tick;
    // And the copy then (HOR-7693): what the end's batch changes, whenever it goes; and the moves on it the server hasn't
    // answered, which its answer must not put on it again (HOR-7990).
    ending.copy = copyOf(this.sync.save);
    ending.copyVersion = this.sync.held;
    ending.inCopy = this.sync.movesUnconfirmed?.() ?? new Set();
  }

  /**
   * The page closes: its last batch goes with keepalive, outliving it, as the run's end (`left`, or the end the game asked
   * for: a death, a win, SAVE AND EXIT). A browser closing a tab hides it first (visibilitychange, then pagehide), so the
   * hidden page's batch is usually on its way: one still being taken goes as the end itself (post); one already sent may
   * never arrive (a plain request dies with the page) or never be answered, so it's sent again, with keepalive, as the
   * end, which the server takes in its place or after it (online/src/runs.ts batch). Turns played after it was taken, a
   * round trip's at most, stay unsent.
   */
  leave() {
    if (this.over || this.leaving || this.sync.newer) return;
    this.leaving = true;
    // The run's own end where the game has asked for one (HOR-7693): a batch on its way without it (its end held for the
    // moves waiting) goes again as that end, never `left`, which locks no Hardcore hero and dropped her death.
    const end: GameEnd = this.ending?.end ?? 'left';
    const record = end === 'won' && this.ending?.record !== undefined ? { record: this.ending.record } : {};
    const flight = this.flight;
    if (flight) {
      if (!flight.end) {
        const { next: _next, ...batch } = flight;
        void this.client.runBatch(this.mode, { ...batch, end, ...record }, true);
      }
      return;
    }
    if (!this.sending) void this.send({ end, keepalive: true, ...record });
  }

  /** A guard failure on the page (frameGuard.ts onFail, HOR-8129): counted, the first one's system, act and tick kept. */
  noteGuardFail(where: string) {
    if (this.over) return;
    this.guardFails.count = Math.min(this.guardFails.count + 1, GUARD_FAILS_MOST);
    this.guardFails.first ??= { where: String(where).slice(0, GUARD_WHERE_MOST), act: this.act, tick: this.ticks + this.turns.length };
  }

  /**
   * The page hides: the run stands still till it shows again (the next frame says so), and what's waiting goes now
   * (keepalive), its checksum the world's as it hid, taken here (`hid`, HOR-7503): the game's own work as the page hides
   * (its pause, its run checkpointed, its gold banked) runs in listeners before or after this one, and the batch's
   * moment comes after them all, so a checksum taken then could hold what that work touched, a world no tick had and its
   * replay never reaches. The game calls this first (Game.ts onPageHidden); the page's own listener finds it done.
   */
  hidden() {
    if (this.over) return;
    if (!this.hid) this.hid = { tick: this.ticks + this.turns.length, sum: this.sum() >>> 0, check: this.check(), at: ++this.moments };
    this.stop('pause');
    if (!this.sending) void this.send({ keepalive: true });
  }

  /** Whether this run's tail holds the device's place already: an older run's found there was moved aside (HOR-8446). */
  private tailPlaced = false;

  /** The Hardcore tail, the turns since the last confirmed batch, onto the device. */
  private keepTail() {
    try {
      if (!this.tailPlaced) {
        const older = storedTail(this.mode);
        if (older && older.run !== this.ticket.run) setAside(this.mode, older);
        this.tailPlaced = true;
      }
      storage()?.setItem(TAIL_KEY(this.mode), JSON.stringify(this.storedTail()));
    } catch {
      // A full storage keeps no tail: the hero waits locked if the run ends without its last batch.
    }
  }
}

/** An older run's tail kept aside (HOR-8446), the newest last; one for the same run replaced. */
function setAside(mode: OnlineMode, tail: StoredTail) {
  const aside = [...tailsAside(mode).filter((t) => t.run !== tail.run), tail].slice(-TAILS_ASIDE_MOST);
  storage()?.setItem(TAILS_ASIDE_KEY(mode), JSON.stringify(aside));
}

/** The older runs' tails kept aside (HOR-8446), oldest first. */
function tailsAside(mode: OnlineMode): StoredTail[] {
  try {
    const kept = storage()?.getItem(TAILS_ASIDE_KEY(mode));
    const list = kept ? (JSON.parse(kept) as unknown) : [];
    return Array.isArray(list) ? list.filter((t): t is StoredTail => !!t && typeof (t as StoredTail).run === 'string') : [];
  } catch {
    return [];
  }
}

/** The tail kept for `run` (the last run's or one aside), gone; with no run, the last run's. */
export function dropTail(mode: OnlineMode, run?: string) {
  try {
    const store = storage();
    const kept = store?.getItem(TAIL_KEY(mode));
    if (kept && (!run || (JSON.parse(kept) as StoredTail).run === run)) store?.removeItem(TAIL_KEY(mode));
    if (!run) return;
    const aside = tailsAside(mode);
    const left = aside.filter((t) => t.run !== run);
    if (left.length === aside.length) return;
    if (left.length) store?.setItem(TAILS_ASIDE_KEY(mode), JSON.stringify(left));
    else store?.removeItem(TAILS_ASIDE_KEY(mode));
  } catch {
    // Nothing kept.
  }
}

function storedTail(mode: OnlineMode): StoredTail | null {
  try {
    const kept = storage()?.getItem(TAIL_KEY(mode));
    return kept ? (JSON.parse(kept) as StoredTail) : null;
  } catch {
    return null;
  }
}

/**
 * As an online page opens (page.ts), before its save is read: a run the last page left open ends now (a reload mid-run:
 * unranked, the hero keeping what the server confirmed), its Hardcore tail sent if the device kept one; a tail kept
 * for a run the server ended by its silence goes too. Answers the server's state after, or null where it can't be read.
 * `ended` hears of a run of this device's that the page before left (HOR-7092: the camp says so), `locked` where its
 * Hardcore hero waits for her tail.
 */
export async function recoverRuns(client: OnlineClient, mode: OnlineMode, ended?: (run: { locked: boolean }) => void): Promise<RunState | null> {
  const state = await client.runState(mode);
  if (state.status !== 200) return null;
  const tail = storedTail(mode);
  const open = state.body.open;
  let mine: string | null = null;
  try {
    mine = storage()?.getItem(RUN_KEY(mode)) ?? null;
  } catch {
    // No storage.
  }
  // A run another device plays, still sending: left to it (starting a run here would end it). One this device left,
  // or one fallen quiet, ends now.
  if (open && mine !== open.run && tail?.run !== open.run && open.quiet < QUIET_ALIVE_MS) return state.body;
  // The page before's own run: ended now, or by the server's silence while no page played.
  const own = (open && (mine === open.run || tail?.run === open.run)) || (!open && !!mine);
  if (mine && (!open || mine === open.run)) {
    try {
      storage()?.removeItem(RUN_KEY(mode));
    } catch {
      // Nothing kept.
    }
  }
  // A hero waiting for her tail, or one the server settled without it (HOR-9228): a death in a tail come late stands.
  const waiting = (run: string) => state.body.locked.some((l) => l.run === run && l.replay === 'waiting') || !!state.body.settled?.includes(run);
  if (tail && ((open && tail.run === open.run) || waiting(tail.run))) {
    const answer = await sendTail(client, mode, tail);
    if (answer.status === 200 || answer.status === 404 || answer.status === 409) dropTail(mode);
    // A tail refused for good (400: more turns than any tail may carry, or not one) is never taken: dropped, and the run
    // ends all the same, her hero locked till LAY TO REST, never left open and unlocked (HOR-7092).
    else if (answer.status === 400) {
      dropTail(mode);
      if (open) await client.runEnd(mode, open.run);
    }
  } else if (open) await client.runEnd(mode, open.run);
  if (tail && !(open && tail.run === open.run) && !waiting(tail.run)) dropTail(mode);
  // Older runs' tails kept aside (HOR-8446): each sent while its hero waits for it, else dropped.
  for (const aside of tailsAside(mode)) {
    if (waiting(aside.run)) await sendKept(client, mode, aside);
    else dropTail(mode, aside.run);
  }
  const after = await client.runState(mode);
  const run = open?.run ?? mine;
  // A run found ended already is said only where the page's going ended it (left, a reload, the silence), never a
  // death or a win whose answer the page didn't wait for.
  const left = open ? true : run ? ['left', 'reload', 'silence'].includes(String((await client.runProof(mode, run)).body.reason)) : false;
  if (own && run && left) ended?.({ locked: mode === 'hardcore' && after.status === 200 && after.body.locked.some((l) => l.run === run) });
  return after.status === 200 ? after.body : null;
}
