// A replay's job and its verdict (HOR-7090; the design, section 6): what the account object hands the replay service to
// prove a run's acts, and what the service answers. The service (tools/replay/) plays the job headlessly on the run's
// own build and reports what it saw; the account object judges it (`judge`), so every rule stays on the server.
//
// - **The job** is a run up to an act (`upTo`): the save it started from, each act's seed and header, every batch's
//   turns and the world's checksum the batch claimed, and a Hardcore tail's turns. An act N replays from the run's
//   start: the acts before it are played through and checked on the way (HOR-7086), so one job proves acts 1 to N.
// - **The verdict** says where the replay first parted from a batch's checksum, if it did; whether the hero died and
//   when; and the items she held at the checkpoints, so a batch's item that no replay made is a forged one.
/** The online modes the job names (online/src/env.ts's union, repeated so the root tsconfig needs no Worker types). */
type Mode = 'softcore' | 'hardcore';
import type { BatchCheck, StepTrail, Trail } from './batchCheck.ts';
import { stableJson, textHash } from './saveHash.ts';

/**
 * An item's hash as a claim and a replay compare it: what the item is, never where it lies (`at`, which a move in her bag
 * changes), so a batch's snapshot and a replay's checkpoint name the same item the same. A stack's size (`count`, an
 * essence's) is in it (HOR-7090): a pickup joins her stack, so the essences a run found come as a stack grown, and a
 * stack claimed past what its replay picked up is an item never made as claimed. The replay notes each version it holds
 * at the moment a batch's checksum was taken (the save's copy with it) and after each command, as the batches claim
 * them.
 */
export function itemHash(item: unknown): Promise<string> {
  const { at: _at, ...what } = (item ?? {}) as Record<string, unknown>;
  return textHash(stableJson(what));
}

export const JOB_VERSION = 1;

/**
 * Staging's simulation as a replay service holds it (HOR-7718): "dev." and the first 12 hex of its R2 object's etag, a
 * name of its own each time `bundle.ts put staging` puts it. Staging's runs all call as build "dev", and a service keeps
 * a build it already holds (service.ts `take`), so under the one name "dev" the replay box played 10 Nov's simulation
 * (646c4c326) for every beta update after it, and refused every honest Terror run of 11 Nov's. A release's simulation
 * is put once under its own id, and keeps it.
 */
export const SERVED_DEV = /^dev\.[0-9a-f]{12}$/;

/** The build a served name stands for: its R2 key's (`builds/<build>.sim.gz`) and the game's build as it loads ("dev").
 *  A fork build id (`<base>-fork.N`) replays the base simulation it was cut from. */
export const simulationOf = (served: string) =>
  SERVED_DEV.test(served) ? 'dev' : served.replace(/-fork\.\d+$/, '');

/** An act of the run: its seed (the server's, run_acts) and the header its first batch carried, without the save. */
export interface JobAct {
  n: number;
  seed: number;
  header: Record<string, unknown> | null;
  /** The commands after the act's last tick (its last batch's log). */
  tail: unknown[];
}

/** A batch as the server kept it: its turns (inputLog.ts TurnWriter, base64) and the checksum after them. */
export interface JobBatch {
  n: number;
  act: number;
  /** The run's ticks before this batch's turns, and how many it carries. */
  from: number;
  count: number;
  turns: string;
  /** The world's checksum (checksum.ts `all`) the game sent with it. Null for a Hardcore tail, which has none. */
  sum: number | null;
  /** What the batch said of its world beside `sum` (HOR-8070, batchCheck.ts): what a parting names. None before it. */
  check?: BatchCheck;
  /**
   * Its checksum held back from a player's replay (HOR-8447, playerReplays.ts): `sum` null and no `check`, its tick a
   * checkpoint met as the replay reaches it, and the world's checksum there named in the verdict's `sums` (the job's
   * `sumsAt` holds its tick), which the server sets against the checksum the run sent. Never in a box's job.
   */
  blind?: true;
  /**
   * The world's checksum every TRAIL_EVERY ticks of its act within the batch, as its page took it (HOR-8849, run.ts
   * trailed; its log's `diag.trail`): the box's replay sets its own world's against it, and its refusal names the first
   * stretch where the two parted (batchCheck.ts trailWindow). Proves nothing and refuses nothing. Never in a player's job.
   */
  trail?: Trail;
  /**
   * The act's opening steps within the batch, as its page took them (HOR-9268, run.ts stepSums; its log's `diag.steps`):
   * the world's checksum by part at the act's start and every STEP_EVERY ticks to STEP_UPTO. The box's replay sets its
   * own against them once a checkpoint parts, and its refusal names the first part and step apart (batchCheck.ts
   * stepsApart). Proves nothing and refuses nothing. Never in a player's job.
   */
  steps?: StepTrail;
}

/**
 * A save action the server applied while the run was open (a smith's window mid-run: a buy, a gamble, Imbue), with the
 * seed and stamp it rolled with: the game's copy rolled with the same (sync.ts), so its replay does too (play.ts).
 * `key` is the action as read (actionCheck.ts readAction), in stable JSON.
 */
export interface JobAction {
  key: string;
  seed: number;
  stamp: number;
}

export interface ReplayJob {
  v: typeof JOB_VERSION;
  /** `<account>:<mode>:<run>:<upTo>`, and `:tail` for a Hardcore tail's. */
  id: string;
  account: string;
  mode: Mode;
  run: string;
  cls: string;
  kind: string;
  difficulty: string;
  tier: number | null;
  /** The build the run was played on (its simulation replays it) and the game data's hash (its sim pack). */
  build: string;
  data: string;
  /** The run's seed (the world's, Game.newWorld). */
  seed: number;
  /** The server's time as it gave the ticket (ms): the run's own clock its items' ids are made by (items.ts useIdClock). */
  started: number;
  /** The save as the run started (JSON). */
  start: string;
  acts: JobAct[];
  /** Every batch of acts 1 to `upTo`, in order; a Hardcore tail's turns last (`sum` null). */
  batches: JobBatch[];
  /** The save actions taken during the run, in order, with the server's seeds (absent: none). */
  actions?: JobAction[];
  /**
   * The hero's re-draft the server held open as the run's ticket was taken (HOR-9367, runs.ts `redraft_held`): her
   * logged redraftOpen was answered with it, not a hand of its own, and her replay plays her re-draft from it
   * (tools/replay/redraft.ts). Null with none held; absent on a run ticketed before it was noted, whose logged re-draft
   * no replay plays (the hand it was answered with unknown: an honest run would be refused).
   */
  redraftHeld?: Record<string, unknown> | null;
  upTo: number;
  /** Ms the replay may take before it's given up (not a verdict on the run). */
  timeout?: number;
  /**
   * A player's replay (HOR-8447, playerReplays.ts): the run's ticks the world's checksum is noted at, as the verdict's
   * `sums`: a tick the run never sent a checksum for, and each blind batch's last. Never in a box's job.
   */
  sumsAt?: number[];
  /** Server commit-reveal seeds per 10s epoch and per offer sequence. */
  epochSeeds?: Record<number, { seed: number; turnsHash: string }>;
  offerSeeds?: Record<number, { tick: number; seed: number; turnsHash: string }>;
  /** The run's committed epochs as the server holds them (turns hash, act bounds and next seed). */
  epochs?: Array<{
    idx: number;
    act: number;
    tickStart: number;
    tickEnd: number;
    turnsHash: string;
    actCompleted?: boolean;
    final?: boolean;
    nextSeed: number;
  }>;
}

/** What the replay saw: the service's answer. */
export interface ReplayVerdict {
  v: typeof JOB_VERSION;
  id: string;
  /**
   * The replay couldn't run (its build or sim pack missing, a crash, a timeout): no verdict on the run, tried again
   * later. Everything below is empty.
   */
  error?: string;
  /**
   * The error was the places' where replays run, not the job's (HOR-7484): the service down or unanswered, a container
   * that failed, a broken answer (replayer.ts). It waits and is tried again without spending one of the job's tries.
   */
  infra?: boolean;
  /**
   * A background job the replay box stopped for a job that would have waited (HOR-7772's red team, round 3: the box's
   * spare room alone, tools/replay/service.ts): nothing about the run, an outage's too (`infra`). The Worker parks it.
   */
  preempted?: boolean;
  /**
   * The replay's process died as it played (HOR-8330, tools/replay/service.ts): out of its heap, or killed for the
   * place's memory. The job's own (played again, it dies again), not an outage's: the account object holds it for a
   * moderator at its second death in a row (replays.ts `verdict`, REPLAY_DEATHS) rather than spending every try on it.
   */
  crashed?: boolean;
  /**
   * The error was the run's own start, which no replay of this build can play (HOR-7600): Akara's re-draft before its
   * first act ('redraft'), its cards picked in the camp, where nothing is logged, and its picks the batches' alone till
   * the re-draft is a save action (HOR-7599); or 'build' (HOR-7802), a run its page played on another build than the
   * replay's simulation (tools/replay/start.ts otherBuild), which no checksum of this one can match. Never held against
   * the run or its account: no try spent, no flag.
   */
  unplayable?: string;
  /**
   * A 'redraft' whose start re-draft is logged as the run's first actions and left open or broken by another action
   * (HOR-9367, tools/replay/redraft.ts): its screen is the page's whole screen and a run starts only once it closes, so no
   * honest page logs that; a modified one dodging its replay does. Set only by a replay that plays logged re-drafts.
   */
  redraftDodge?: boolean;
  /**
   * The first checkpoint the replay parted from: the run's tick it was due at, its act, and why. Null: none did. With
   * its batches' trails (HOR-8849, a box's job), `window`: the run's last tick the page's world and the replay's agreed
   * at and the first they differed at, which `why` names too.
   */
  parted: {
    act: number;
    tick: number;
    why: string;
    parts?: string[];
    window?: [number, number];
    /**
     * With its batches' opening steps (HOR-9268, a box's job): the run's tick of the first step whose parts differed and
     * which, and every step compared with the parts apart there, which `why` names too (batchCheck.ts stepsApart).
     */
    steps?: { tick: number; parts: string[]; steps: [tick: number, parts: string[]][] };
  } | null;
  /** The acts played to their last batch with every checkpoint agreeing. */
  agreed: number[];
  /** The run's tick she died at in the replay, or null. */
  died: number | null;
  /**
   * The run's ticks a last boss fell at in the replay (Baal's, a Terror tier's boss's: the game's `boss` event with
   * `last`), HOR-7484; and the end the run's game called as the replay played it (`death`, `won`, `quit`...), with its
   * tick, where it called one. Absent from a build before them.
   */
  lastBosses?: number[];
  /** The run's ticks a Horadric Codex dropped at in the replay (the game's `codex` event, HOR-7684). Absent from a build before it. */
  codexes?: number[];
  /**
   * A run of The Siege as the replay ended it (HOR-8155: the place Game.siegeRecord writes as its best): the deepest
   * tier its clock reached, the kills and the seconds it played, each the most seen of its world's and of the best its
   * own game wrote to its save (`siegeBestOf`). Absent where the replay's world held no Siege run, and from a build
   * before it.
   */
  siege?: SiegePlace;
  end?: string;
  endTick?: number;
  /**
   * Every item the hero held at a checkpoint or a command that the run's start save didn't hold as it is, or not as she last
   * held it there (`lastHeld`, HOR-8449): its id and its hash (itemHash), each version seen.
   */
  items: Record<string, string[]>;
  /**
   * Each item noted against how she last held it (play.ts ItemNotes, HOR-8449), so a version back as it began is in `items`
   * where she held it again. Absent from a build before it, whose replay noted against the start save alone (`judge`).
   */
  lastHeld?: true;
  /** Her gold and experience gained since the run's start at its last checkpoint (runPatch.ts gainsOf), the most seen. */
  gold: number;
  xp: number;
  /** Hard-reject fault codes found during replay: illegal_move, stale_screen_cmd, offer_seed_mismatch, epoch_seed_mismatch. */
  faults?: string[];
  /** Exact simulated essence delta map between start and end saves. */
  essences?: Record<string, number>;
  /** Exact simulated gold gain. */
  goldDelta?: number;
  /**
   * The most of each of what the hero had reached at the run's start or any checkpoint (runPatch.ts progressOf: her
   * level, her build's points, the difficulties and Terror tiers opened...). Absent from a build before HOR-7090's audit.
   */
  reach?: Record<string, number>;
  /**
   * Every mark the replay's save held at the run's start or any checkpoint or command (HOR-7598, runPatch.ts marksOf):
   * Pandemonium's keys and organs by id, the Clone her Stone called, her Terror offers that are the Moo Moo Farm. Absent
   * from a build before it.
   */
  marks?: string[];
  /**
   * Her life at the last checkpoint the replay met, a share of its most (0 to 1): a Hardcore tail's job says how she
   * stood as the server last heard of her (HOR-7465). Absent from a build before it.
   */
  life?: number;
  ticks: number;
  /** Real seconds: the replay's play and its page's boot. */
  seconds: number;
  bootSeconds: number;
  /** The replaying process's peak resident memory, MB. */
  maxRssMB: number;
  /**
   * What the replay's process measured of it (HOR-7982, tools/replay/worker.ts): its own CPU seconds (user and system,
   * against `seconds`: a share far under 1 is the box's other work, not this job's), which job of the process it was
   * (from 1: a process's memory grows with each), and its heap as it ended, MB. Absent from a build before it.
   */
  cpuSeconds?: number;
  processJob?: number;
  heapMB?: number;
  /**
   * The replay benchmark's measures (HOR-7989, tools/replay/benchmark.ts), only where its process is asked for them
   * (D2S_BENCH_PARTS): each act's ticks, its wall seconds and the share of them in the game's own step (`sim`), and the
   * run's seconds in the world's checksums, in noting her items and in the page's timers between ticks.
   */
  parts?: { acts: { act: number; ticks: number; seconds: number; sim: number }[]; checksum: number; items: number; timers: number };
  /**
   * The world's checksum at each of the job's `sumsAt` ticks the replay stepped (HOR-8447: a player's replay), by the
   * run's tick. Absent where the job asks for none.
   */
  sums?: Record<string, number>;
  /**
   * A Tools of the Trade win proven with this many empty ticks after its log's last turn (HOR-8850, tools/replay/format.ts
   * craftEndBehind): its build sent the end's checksum 1 or 2 catch-up ticks past The Smith's fall, and the replay service
   * played them as the page did. Absent everywhere else.
   */
  endTicks?: number;
  /** Where it was played (replayer.ts play: 'url', 'pc' or 'containers'), and the places passed first and why ('url full'). */
  place?: string;
  passed?: string[];
  /**
   * The simulation it was played on (replayer.ts play, HOR-7979): the name the service was handed it under (staging's
   * `dev.<its etag>`, a release's id) and its R2 key. A refusal is asked again by itself once that key holds another
   * (replays.ts recheckRefused). Absent from a verdict before it, and where no place played it.
   */
  simulation?: string;
  simulationKey?: string;
}

/** A run of The Siege's place: its deepest tier, its kills and the seconds it played (siege.ts SiegeBest). */
export interface SiegePlace {
  tier: number;
  kills: number;
  time: number;
}

/**
 * A replay's world's Siege place (HOR-8155), as Game.siegeRecord writes it as the class's best: the deepest tier noted
 * (siege.ts noteDepth, every tick), its kills (World.kills) and its played seconds (siege.ts siegePlayed: stopped at
 * `held` while an act's portals wait, HOR-8616, so a replay at a boss's portals reads the time its game would write);
 * null where the world holds no Siege run. Read as plain data: the replay's page hands its world over
 * (tools/replay/play.ts).
 */
export function siegeReached(world: unknown): SiegePlace | null {
  const w = world as { siege?: { deepest?: unknown; began?: unknown; held?: unknown } | null; kills?: unknown; time?: unknown } | null | undefined;
  const siege = w?.siege;
  if (!siege || typeof siege.deepest !== 'number' || typeof siege.began !== 'number' || typeof w.time !== 'number') return null;
  const now = typeof siege.held === 'number' ? siege.held : w.time;
  return { tier: siege.deepest, kills: typeof w.kills === 'number' ? w.kills : 0, time: Math.max(0, now - siege.began) };
}

/**
 * The best a save holds of `cls`'s Siege record (Save.siege, siege.ts siegeEnded), as a place, or null. A replay takes it
 * once its own game wrote it (Game.siegeRecord at the run's end), never the start save's own: an older run's best there
 * would stand in for what this one never reached.
 */
export function siegeBestOf(save: unknown, cls: string): SiegePlace | null {
  const best = (save as { siege?: Record<string, { best?: { tier?: unknown; kills?: unknown; time?: unknown } } | undefined> } | null | undefined)?.siege?.[cls]?.best;
  if (!best || typeof best.tier !== 'number' || typeof best.kills !== 'number' || typeof best.time !== 'number') return null;
  return { tier: best.tier, kills: best.kills, time: best.time };
}

/** The most of each of two Siege places seen (a replay's checkpoints): its tier, kills and time only grow in play. */
export const mostSiege = (was: SiegePlace | undefined, now: SiegePlace): SiegePlace =>
  was ? { tier: Math.max(was.tier, now.tier), kills: Math.max(was.kills, now.kills), time: Math.max(was.time, now.time) } : now;

/** An item a batch brought into the save (gainsOf's added or changed), with the act it came in. */
export interface ClaimedItem {
  id: string;
  act: number;
  hash: string;
}

/** What the account object holds of a run that the verdict is judged against. */
export interface RunClaims {
  /** The acts the job replays (1 to upTo). */
  upTo: number;
  /** The items its batches brought, acts 1 to upTo. */
  items: ClaimedItem[];
  /**
   * The run's start save's essence stacks among them (HOR-8449): each one's hash as the run began, by id. A replay from a
   * build before `lastHeld` never noted one back as it began (`judge`).
   */
  startStacks?: Record<string, string>;
  /** The gold and experience its batches gained, acts 1 to upTo. */
  gold: number;
  xp: number;
  /** The most of each of what its batches' saves said she had reached (runPatch.ts progressOf), where they said. */
  reach?: Record<string, number>;
  /** The marks its batches' saves held that the save before each didn't (runPatch.ts marksOf), acts 1 to upTo (HOR-7598). */
  marks?: string[];
  /** The run's tick its batches said she died at, if they did. */
  died: number | null;
  /** The run's ticks its batches said a last boss fell at (`boss` events with `last`), acts 1 to upTo (HOR-7484). */
  lastBosses?: number[];
  /** The run's ticks its batches said a Horadric Codex dropped at (`codex` events), acts 1 to upTo (HOR-7684). */
  codexes?: number[];
  /** How the run ended, where the job replays it to its end: a win must be the replay's too. */
  won?: boolean;
  /**
   * The best a run of The Siege's batches wrote of its class's record (HOR-8155, siegeRows.ts `siege_results`), where
   * the job replays it to its end: the board's row is it, so the replay must have reached it.
   */
  siege?: SiegePlace;
  /** True for a Hardcore tail's job: whether she died is the replay's to say. */
  tail: boolean;
  /** Claimed essence deltas for the Milestone 2 essence check (optional). */
  essences?: Record<string, number>;
}

/** The account object's reading of a verdict. */
export type Judgment =
  | { kind: 'error'; why: string }
  | { kind: 'proven'; acts: number[]; died: number | null }
  | { kind: 'refused'; act: number; tick: number; why: string };

/** Experience claimed past the replay's by no more than this is the sums' rounding, never a gain (`judge`). */
const XP_SLACK = 1e-6;
/** A death the game claimed is the replay's if it falls within this many ticks of the replay's (a frame's catch-up). */
const DEATH_SLACK_TICKS = 30;
/** A last boss's fall the game claimed is the replay's if it falls within this many ticks of the replay's. */
const BOSS_SLACK_TICKS = 30;
/**
 * A Siege best's time claimed under the replay's by no more than this is the same moment (a frame's catch-up, as a
 * death's DEATH_SLACK_TICKS): seconds.
 */
export const SIEGE_TIME_SLACK_S = 1;

/**
 * A claimed essence stack back as it began, judged by a verdict from a build before `lastHeld` (HOR-8449): its replay
 * noted an item only where it differed from the start save, so a stack used mid-run and filled back by an essence picked
 * up after (Larzuk's Essence on a socket, then the tier boss's drop) never had its start version noted, which the batch
 * that filled it claims. Three honest Terror clears of build 20261120.1 were refused so on 22 Nov. Taken as made where
 * the replay changed that stack too (it used from it as the run did). What it lets past is a stack written back to its
 * start count with no essence found: at most what a run's bosses give (runs.ts holds every batch's essence rise to
 * essencesMost), and only on those builds. A newer build's replay notes the version again where she held it again, and
 * is judged by `items` alone.
 */
function backAsItBegan(verdict: ReplayVerdict, claims: RunClaims, item: ClaimedItem): boolean {
  if (verdict.lastHeld) return false;
  const start = claims.startStacks?.[item.id];
  return start !== undefined && start === item.hash && (verdict.items[item.id]?.length ?? 0) > 0;
}

/**
 * Judges a verdict against what the run claimed: every checkpoint agreed, every item a batch brought made by the replay
 * as it was claimed, no more gold or experience than the replay gained, nothing reached past the replay's, and a death
 * where the replay has one.
 */
export function judge(verdict: ReplayVerdict, claims: RunClaims): Judgment {
  if (verdict.error) return { kind: 'error', why: verdict.error };
  if (verdict.parted) return { kind: 'refused', act: verdict.parted.act, tick: verdict.parted.tick, why: verdict.parted.why };
  const last = claims.upTo;
  if (Array.isArray(verdict.faults) && verdict.faults.length > 0) {
    return { kind: 'refused', act: last, tick: verdict.ticks, why: `replay fault: ${verdict.faults.join(', ')}` };
  }
  if (claims.essences && verdict.essences) {
    for (const [k, claimed] of Object.entries(claims.essences)) {
      const replayed = Number(verdict.essences[k] ?? 0);
      if (claimed > replayed + 1e-9) return { kind: 'refused', act: last, tick: verdict.ticks, why: `${claimed} ${k} essence claimed, ${replayed} replayed` };
    }
  }
  if (verdict.goldDelta !== undefined && claims.gold > verdict.goldDelta + 1e-6) {
    return { kind: 'refused', act: last, tick: verdict.ticks, why: `${claims.gold} gold claimed, ${verdict.goldDelta} replayed` };
  }
  for (const item of claims.items) {
    if (verdict.items[item.id]?.includes(item.hash) || backAsItBegan(verdict, claims, item)) continue;
    return { kind: 'refused', act: item.act, tick: verdict.ticks, why: `item ${item.id} was never made as claimed` };
  }
  if (claims.gold > verdict.gold) return { kind: 'refused', act: last, tick: verdict.ticks, why: `${claims.gold} gold claimed, ${verdict.gold} replayed` };
  // Experience is fractional, and the two sides add its rises at different steps (the batches' saves, the replay's
  // checkpoints and commands), so their sums part in the last digits (HOR-7600: an honest smith's run refused for
  // "421.64510550213765 experience claimed, 421.6451055021376 replayed"): a millionth of a point is no gain.
  if (claims.xp > verdict.xp + XP_SLACK) return { kind: 'refused', act: last, tick: verdict.ticks, why: `${claims.xp} experience claimed, ${verdict.xp} replayed` };
  // What she reached (HOR-7090): no batch's save may say more than the replay ever had, her level, her build's points,
  // the difficulties, the Terror ladder, the shards. Each only grows in play, and a batch's copy is taken no later
  // than its checkpoint, so an honest claim is never past the replay's. A verdict from a build before it says nothing.
  if (claims.reach && verdict.reach) {
    for (const [k, v] of Object.entries(claims.reach)) {
      // A reading the replay's build doesn't take (HOR-7484's Skill Modifier points and Cain's quests, on a run played
      // before them) says nothing either way.
      if (!(k in verdict.reach)) continue;
      if (v > verdict.reach[k]) return { kind: 'refused', act: last, tick: verdict.ticks, why: `${k} ${v} claimed, ${verdict.reach[k]} replayed` };
    }
  }
  // What the batches' saves gained that play must make (HOR-7598): a Pandemonium key or organ found, the Clone called, a
  // Terror offer that's the Moo Moo Farm. Each the replay's save must have held; a verdict from a build before it says
  // nothing.
  if (verdict.marks) {
    const held = new Set(verdict.marks);
    const never = (claims.marks ?? []).find((m) => !held.has(m));
    if (never) return { kind: 'refused', act: last, tick: verdict.ticks, why: `${never} claimed, never replayed` };
  }
  // A death the batches said happened must be the replay's too (a Hardcore tail's death is the replay's alone to say).
  if (!claims.tail && claims.died !== null && (verdict.died === null || Math.abs(verdict.died - claims.died) > DEATH_SLACK_TICKS)) {
    return { kind: 'refused', act: last, tick: claims.died, why: 'a death the replay never had' };
  }
  // A last boss's fall the batches said happened (what a win and the ladder's rise rest on) must be the replay's too
  // (HOR-7484: a Terror "win" ten seconds in ranked first, proven by a replay that never asked how it ended). A verdict
  // from a build before it says nothing.
  if (verdict.lastBosses) {
    for (const tick of claims.lastBosses ?? []) {
      if (!verdict.lastBosses.some((t) => Math.abs(t - tick) <= BOSS_SLACK_TICKS)) return { kind: 'refused', act: last, tick, why: "a last boss's fall the replay never had" };
    }
  }
  // A Codex the batches said dropped (HOR-7684: a Skill Modifier point the server let pass for it) must be the replay's
  // too, each its own. A verdict from a build before it says nothing.
  if (verdict.codexes) {
    const dropped = [...verdict.codexes];
    for (const tick of claims.codexes ?? []) {
      const at = dropped.findIndex((t) => Math.abs(t - tick) <= BOSS_SLACK_TICKS);
      if (at < 0) return { kind: 'refused', act: last, tick, why: 'a Horadric Codex the replay never dropped' };
      dropped.splice(at, 1);
    }
  }
  // The best a run of The Siege wrote for its board (HOR-8155): no deeper than the replay's clock reached, no more kills
  // than it made, and not ranking above the replay's own place by a shorter time (the board's order, siege.ts rankRuns).
  // A claim under the replay's on tier or kills ranks below what she earned and is no gain. siegeFault held tier and
  // time to the run's clock as the batch came; kills only the replay can count. Every replay that plays a Siege run
  // notes its place (no service before it starts one: tools/replay/start.ts), so a best whose replay noted none was
  // never played.
  if (claims.siege) {
    const claimed = claims.siege;
    const replayed = verdict.siege;
    const tick = verdict.endTick ?? verdict.ticks;
    if (!replayed) return { kind: 'refused', act: last, tick, why: 'a Siege best the replay never played' };
    if (claimed.tier > replayed.tier) return { kind: 'refused', act: last, tick, why: `Siege tier ${claimed.tier} claimed, ${replayed.tier} replayed` };
    if (claimed.kills > replayed.kills) return { kind: 'refused', act: last, tick, why: `${claimed.kills} Siege kills claimed, ${replayed.kills} replayed` };
    if (claimed.tier === replayed.tier && claimed.kills === replayed.kills && claimed.time + SIEGE_TIME_SLACK_S < replayed.time) {
      return { kind: 'refused', act: last, tick, why: `a Siege best at ${claimed.time} s claimed, ${replayed.time} s replayed` };
    }
  }
  // A win whose replay called another end. One whose replay called none (its portal past the turns it plays) is judged
  // by its boss's fall above.
  if (claims.won && verdict.end && verdict.end !== 'won') return { kind: 'refused', act: last, tick: verdict.endTick ?? verdict.ticks, why: `a win the replay ended as ${verdict.end}` };
  const acts = verdict.agreed.filter((a) => a <= last);
  return { kind: 'proven', acts, died: verdict.died };
}

