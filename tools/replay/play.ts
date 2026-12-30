/**
 * A replay job played (HOR-7090; the design, section 6): one online run, from its start up to an act, played again in
 * Node on the run's own build (the balance harness's headless game, tools/harness/headless/boot.ts), every batch's
 * checksum set against the world's as the replay reaches it. The account object judges what this reports
 * (online/src/replayJob.ts `judge`); nothing here decides a run.
 *
 * The page is made as the player's online page was, so the game takes the same paths:
 * - its save is the run's start save, held in memory with the page's mode fixed online (page.ts openOnlinePage);
 * - its run is a stand-in for the game's OnlineRun (src/game/online/run.ts): the ticket's run seed, each act's seed
 *   the server handed out as the act began (takeSeed, nextAct), and the end the game called (a death's tick);
 * - the run starts from the camp the way the ticket says (the waypoint's start: a difficulty, CONTINUE, a Terror offer
 *   or a tier's replay), never from the page's query: a logged query's ?god or ?t= plays nothing here;
 * - the run's view and field policy are the act's header's, and it's in lockstep, as every online run is.
 *
 * Each batch's checksum is the world's as the batch went: after its last tick, or a few ticks later where a frame
 * stepped on before the batch's answer was built (a death's or a boss's batch goes from inside the tick), or between a
 * tick's commands where the run stood still (a level-up's cards). So a checkpoint agrees if the world matches it at
 * any point up to WINDOW ticks after its tick; the first that never does is where the replay parted.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Loader } from '../harness/headless/boot.ts';
import { boot, waitForCamp } from '../harness/headless/boot.ts';
import { stableJson } from '../../online/src/saveHash.ts';
import { itemHash, JOB_VERSION, mostSiege, siegeBestOf, siegeReached, type JobBatch, type ReplayJob, type ReplayVerdict } from '../../online/src/replayJob.ts';
import { checkDiffers, differsLine, stepsApart, stepsLine, trailApart, trailWindow, type BatchCheck } from '../../online/src/batchCheck.ts';
import type { LoggedTurn } from '../../src/game/inputLog.ts';
import { marksSeeds } from '../../src/game/commands.ts';
import { traceLine, writeTrace } from './trace.ts';
import { redraftAsLogged, startRedraftLogged, type RedraftRules } from './redraft.ts';
import { firstHeader, legacyOffer, otherBuild, redraftStart, waypointStart } from './start.ts';

/** Ticks after a checkpoint's own the world may match it at (a frame's catch-up: config.ts MAX_DT is a few ticks). */
export const WINDOW = 8;

/** The tab's word that the page opens in the camp (modeSwitch.ts CAMP_AFTER_RELOAD). */
const CAMP_AFTER_RELOAD = 'd2s:camp-after-reload';
const AUTO_STATS = 'd2s:auto-stats';
/** Options' PULL LOOT kept off (endPull.ts, HOR-8113): the act's end leaves its gear and chests where they fell. */
const END_PULL = 'd2s:end-pull';
/** Options' AUTO OPEN CHESTS kept off (openChests.ts): the act's end leaves its unopened chests on the floor. */
const OPEN_CHESTS = 'd2s:auto-open-chests';

const fromBase64 = (text: string) => new Uint8Array(Buffer.from(text, 'base64'));

/**
 * What the stand-in run heard from the game: its end and the tick it came at, each last boss's fall's tick (HOR-7484),
 * and each Horadric Codex's drop's (HOR-7684).
 */
interface Heard {
  end: string | null;
  endTick: number | null;
  lastBosses: number[];
  codexes: number[];
}

/** The run's ticket as the game reads it (Game.ts: ticket.seed, ticket.run, ticket.kind, ticket.tier, ticket.mode). */
function standInRun(job: ReplayJob, tick: () => number, heard: Heard, trail: Map<number, number> | null, steps: Map<number, number[]> | null = null) {
  const seeds = job.acts.map((a) => a.seed);
  let next = 1;
  let ready: number | null = seeds[0] ?? null;
  return {
    ticket: { run: job.run, cls: job.cls, kind: job.kind, mode: job.mode, difficulty: job.difficulty, tier: job.tier, seed: job.seed, act: { n: 1, seed: seeds[0] }, now: job.started, build: job.build, data: job.data, every: 30_000, silence: 60_000, chain: '' },
    mode: job.mode,
    over: null,
    ranked: true,
    act: 1,
    sum: () => 0,
    begin() {},
    settle: () => Promise.resolve(),
    abandon: () => Promise.resolve(),
    turn() {},
    // The world before a command since the last tick (run.ts commanded, HOR-8096): the replay's batches are the job's.
    commanded() {},
    actHeader() {},
    actTail() {},
    /**
     * A boss's fall (Game.ts bossDown): the last one's, Baal's or a tier's boss's; and a Horadric Codex dropped (Game.ts
     * world.codex's onFound, HOR-7684). Each at the tick the replay stands at.
     */
    event(kind: string, data?: { last?: unknown }) {
      if (kind === 'boss' && data?.last === true) heard.lastBosses.push(tick());
      if (kind === 'codex') heard.codexes.push(tick());
    },
    /**
     * The world's checksum after every TRAIL_EVERY-th tick of the act (Game.ts update, HOR-8849), as the page's run takes
     * it for its batches' trails: at the run's tick that tick ends (`tick` is the one it began at). Only where the job
     * carries trails (a box's): a player's app's never reads the world for it.
     */
    trailed(sum: () => number) {
      trail?.set(tick() + 1, sum() >>> 0);
    },
    /**
     * The world's checksum by part at the act's start and every STEP_EVERY ticks to STEP_UPTO (Game.ts update, HOR-9268),
     * as the page's run takes them for its batches' opening steps: the start before its first tick (the run's tick the
     * act began at), the rest at the run's tick each ends. Only where the job carries steps (a box's).
     */
    stepSums(actTick: number, parts: () => readonly number[]) {
      steps?.set(actTick === 0 ? tick() : tick() + 1, parts().map((p) => p >>> 0));
    },
    stop() {},
    hidden() {},
    leave() {},
    send: () => Promise.resolve(),
    /** The next act's seed, as the server answered the portal's batch: the job's next act's, or none (the run ends there). */
    nextAct: async () => {
      const seed = seeds[next];
      if (seed === undefined) return null;
      next++;
      ready = seed;
      return seed;
    },
    takeSeed() {
      const seed = ready;
      ready = null;
      return seed;
    },
    finish(end: string) {
      if (heard.end === null) {
        heard.end = end;
        heard.endTick = tick();
      }
      return Promise.resolve();
    },
  };
}

/** An act's turns as the replay plays them: decoded batch by batch, where they begin, its checkpoints, its tail. */
export interface ActTurns {
  turns: LoggedTurn[];
  from: number;
  checks: { tick: number; sum: number; batch: JobBatch; check?: BatchCheck; blind?: true }[];
  tailFrom: number | null;
}

/**
 * Each act's turns, decoded batch by batch, and its checkpoints (the act's own tick, the checksum, the batch); or where
 * the job's own turns part from what the game writes: a batch's turns that don't read as the input log's (inputLog.ts
 * readTurns), that hold another count of ticks than the batch says, or that don't follow the act's turns before them.
 * The game never sends such turns, so they're the run's refusal, not a replay that couldn't run (HOR-7460: a forged
 * run's turns made up to break its replay were judged an error, never held against the run or its account).
 */
export function actsOf(job: ReplayJob, readTurns: (bytes: Uint8Array, count: number) => LoggedTurn[]): { acts: Map<number, ActTurns> } | { parted: NonNullable<ReplayVerdict['parted']> } {
  const acts = new Map<number, ActTurns>();
  for (const a of job.acts) if (a.n <= job.upTo) acts.set(a.n, { turns: [], from: -1, checks: [], tailFrom: null });
  for (const b of job.batches) {
    const act = acts.get(b.act);
    if (!act) continue;
    if (act.from < 0) act.from = b.from;
    const parted = (why: string) => ({ parted: { act: b.act, tick: b.from, why: `batch ${b.n}'s turns ${why}` } });
    if (b.from !== act.from + act.turns.length) return parted(`don't follow the act's (tick ${b.from}, the act at ${act.from + act.turns.length})`);
    if (b.sum === null && !b.blind && act.tailFrom === null) act.tailFrom = act.turns.length;
    let read: LoggedTurn[] = [];
    try {
      read = b.count ? readTurns(fromBase64(b.turns), b.count) : [];
    } catch (e) {
      return parted(`don't read: ${(e as Error).message}`);
    }
    if (read.length !== b.count) return parted(`hold ${read.length} ticks, not ${b.count}`);
    act.turns.push(...read);
    // A batch from before the act's first tick (its act still loading, a slow device's: the batches keep their interval
    // to keep the run alive) took its checksum from a world that isn't the act's yet, the camp's or the act's loading
    // hold, and played nothing to prove: no checkpoint (HOR-7090). Every one after it is checked.
    // A blind batch (HOR-8447, a player's replay): its checksum held back, a checkpoint met as it comes, the world's
    // checksum there noted for the server (`sumsAt`).
    if (b.blind && act.turns.length > 0) act.checks.push({ tick: act.turns.length, sum: 0, batch: b, blind: true });
    else if (b.sum !== null && act.turns.length > 0) act.checks.push({ tick: act.turns.length, sum: b.sum >>> 0, batch: b, ...(b.check && { check: b.check }) });
  }
  return { acts };
}

/** An act's checkpoints not yet met, in order: each met where the world matches it at its tick or up to WINDOW after. */
export class Checkpoints<C extends { tick: number; sum: number; check?: BatchCheck; blind?: true }> {
  readonly pending: C[];
  /**
   * What differed from the head checkpoint's check (HOR-8070, batchCheck.ts) at the moment within its window that came
   * closest to it: the fewest parts apart, then the fewest numbers, the earliest of equals. What its parting names.
   */
  private closest: { due: C; differs: ReturnType<typeof checkDiffers>; size: number } | null = null;

  constructor(checks: readonly C[]) {
    this.pending = [...checks];
  }

  /**
   * The world as it stands at the act's `tick` set against the checkpoints due by then, in order, `met` told of each
   * one met; the first that can no longer be met (WINDOW ticks past), else null. The world's checksum is read once,
   * before anything awaits (HOR-7724): every checkpoint due now was taken from this one world, and while `met` awaits
   * (an item's hash) the page's timers run on, so a travel the last tick began (the act's red portal: the veil, the next
   * act; Baal's way onward) moves the world past it. Read again for each, a full batch ending on the act's last tick
   * was met and the act's end batch after it, 0 ticks at the same tick and the same checksum, was set against the next
   * act's world: a player's honest rAb1 was refused ("act 2: the world's checksum differs from batch 20's").
   */
  async meet(tick: number, world: () => number, met: (c: C) => unknown, look?: () => BatchCheck | null): Promise<C | null> {
    if (!this.pending.length || this.pending[0].tick > tick) return null;
    const sum = world() >>> 0;
    // The world's parts and numbers, read with its checksum (HOR-8070), where a checkpoint due now that carries a check
    // isn't met by it: what a parting names.
    const unmet = this.pending.some((c) => c.tick <= tick && c.check && c.sum >>> 0 !== sum);
    const played = unmet && look ? look() : null;
    while (this.pending.length && this.pending[0].tick <= tick) {
      const due = this.pending[0];
      if (due.blind || sum === due.sum >>> 0) {
        this.pending.shift();
        await met(due);
        continue;
      }
      if (due.check && played) this.note(due, played);
      return tick - due.tick >= WINDOW ? due : null;
    }
    return null;
  }

  /** `played` against `due`'s check: kept where it comes closer than any moment before it. */
  private note(due: C, played: BatchCheck) {
    const differs = checkDiffers(due.check!, played);
    const size = differs.parts.length * 1000 + differs.seen.length;
    if (this.closest?.due === due && this.closest.size <= size) return;
    this.closest = { due, differs, size };
  }

  /** What differed from `due`'s check at the moment closest to it (note); null where it carried none. */
  differs(due: C): ReturnType<typeof checkDiffers> | null {
    return this.closest?.due === due ? this.closest.differs : null;
  }
}

/**
 * An act's tail replayed (what came after its last tick: into the portal, out of a smith's window, Baal's ways and
 * Charsi's wares past him), a command at a time, the checkpoints due set against the world after each (`check`), before
 * anything awaits (`after`: her items noted). The run stands still there and its batches keep their interval, each with
 * 0 ticks and the world as the tail had left it so far (HOR-7724): a player's rAa4 sent three at Baal's portal's
 * tick, after her 33rd buy of Charsi's wares, her 37th and CONTINUE TO NIGHTMARE. Checked only once the whole tail had
 * played, the first two could never be met, and her honest run was refused ("act 5: the world's checksum differs from
 * batch 185's"). Null once it's played; `failed`, a command that threw (the run's refusal); `parted`, a checkpoint
 * `check` found could no longer be met.
 */
export async function replayTail(tail: readonly unknown[], play: { command(c: unknown): void; check(): Promise<boolean>; after(): Promise<void> }): Promise<{ failed: string } | 'parted' | null> {
  for (const c of tail) {
    try {
      play.command(c);
    } catch (e) {
      return { failed: (e as Error).message };
    }
    if (!(await play.check())) return 'parted';
    await play.after();
  }
  return null;
}

/**
 * A wait of the replay's on real time (HOR-8133): an item's hash (WebCrypto) settles on a thread pool, while the page's
 * clock is the pump's (boot.ts `play`), which fires the page's timers one a macrotask for as long as the replay waits.
 * On a box busy with other jobs a hash settled a turn or more later than on an idle Mac, and the page's timers ran on
 * further meanwhile: 263c99118's replay, which read the world again after one (before HOR-7724's Checkpoints.meet), set
 * a player's act-end batch against the next act's world on some of the box's jobs and not others, an honest run refused
 * by chance. Every such wait goes through here, and `D2S_REPLAY_YIELD=<n>` (check.ts `--replay-yield`) gives the pump
 * n more turns after each, as a busy box would: what the replay says must not change.
 */
export async function realTime<T>(work: Promise<T>): Promise<T> {
  const result = await work;
  // setImmediate is the process's own (env.ts virtualizes setTimeout alone); a browser's page has none.
  const turn = (globalThis as { setImmediate?: (f: () => void) => unknown }).setImmediate ?? ((f: () => void) => setTimeout(f, 0));
  for (let i = Number(process.env.D2S_REPLAY_YIELD) || 0; i > 0; i--) await new Promise<void>((done) => turn(done));
  return result;
}

/** Her experience as a save holds it (runPatch.ts heroGrowth): within her level, which a level gained takes back down. */
export interface Growth {
  xp: number;
  level: number;
}

/**
 * Her experience gained, counted as the batches count it: each rise of what her bank holds, never a fall (a level
 * gained takes it back down). Past the last boss's fall, also what a bank would hold at each moment (Game.bankableXp,
 * HOR-7881): a hidden page banks her as she stands there (Game.bankHidden), which no log holds, and the batch the hide
 * sends claims it. Read from her bank alone, a replay never saw that bank where a level came before the portal, her
 * experience within the new one below it: a player's honest Terror clear was refused, "1163306.2770406802
 * experience claimed, 1153469.7914387297 replayed". Every value read is one her bank held or a bank of her as she stood
 * would have, in the order they came, and her bank is read only when it moved (a bank that stood still under her as she
 * gained isn't read again at each step), so the count never comes to more than the rises of her experience in the
 * replay: what she gained there.
 */
export class ExperienceCount {
  /** The experience counted so far: the verdict's `xp`. */
  gained = 0;
  private last: number;
  /** Her bank as last read. */
  private bank: Growth;

  constructor(start: Growth) {
    this.last = start.xp;
    this.bank = { ...start };
  }

  /** Her bank as the save holds it now (heroGrowth), and what a bank now would hold (Game.bankableXp; null: none would). */
  see(bank: Growth, standing: number | null) {
    const moved = bank.xp !== this.bank.xp || bank.level !== this.bank.level;
    this.bank = { ...bank };
    if (standing === null || moved) this.rise(bank.xp);
    if (standing !== null) this.rise(standing);
  }

  private rise(xp: number) {
    if (xp > this.last) this.gained += xp - this.last;
    this.last = xp;
  }
}

/**
 * Her items as the replay notes them into the verdict (`items`): every version of each she held at a checkpoint or a
 * command, its hash (replayJob.ts itemHash) once, each set against how she last held it (the start save's at first). An
 * item she never changed is never noted; one changed and then back as it began is noted again, so its start version is
 * made too. A Larzuk's Essence used off her stack of five mid-run and the tier boss's one picked up after (HOR-8449)
 * made her stack of five again, which the batch that picked it up claims (runPatch.ts gainsOf, against the server's
 * four): set against the start save alone it was never noted, and three honest Terror clears on 22 Nov were refused,
 * "item … was never made as claimed". A stale copy's five (HOR-8125) stays refused: the replay never held five again.
 */
export class ItemNotes {
  /** Each item as she last held it, by id (stableJson, where it lies included). */
  private readonly held: Map<string, string>;

  constructor(start: Iterable<[string, unknown]>) {
    this.held = new Map([...start].map(([id, item]) => [id, stableJson(item)]));
  }

  /** Her items now (`now`, by id): each changed since she last held it noted into `items` by its hash. */
  async note(now: Iterable<[string, unknown]>, items: Record<string, string[]>, hash: (item: unknown) => Promise<string> = itemHash) {
    for (const [id, item] of now) {
      const json = stableJson(item);
      if (this.held.get(id) === json) continue;
      this.held.set(id, json);
      const h = await hash(item);
      const seen = (items[id] ??= []);
      if (!seen.includes(h)) seen.push(h);
    }
  }
}

/**
 * A refusal that isn't a checksum's (a command the replay couldn't do, a tick it stands in a screen for) as the verdict
 * says it, with what had already gone wrong by then (HOR-9300, HOR-9034): a checkpoint due by then the replay's world
 * hadn't met, its window still open (`unmet`: its batch, the run's tick it was due at, and what differed at the moment
 * closest to it, batchCheck.ts `differsLine`), and the stretch of the trail the worlds parted in (`apart`). "a command
 * failed: no gear screen to press collectAll on, batch 4's checksum due at tick 10291 unmet by then (floor; ...)". The
 * moderation log's readers take each clause back (why.ts). The refusal is the same with them or without.
 */
export function refusalAfter(why: string, after: { unmet?: { batch: number; tick: number; line: string } | null; apart?: [number, number] | null }): string {
  const { unmet, apart } = after;
  const due = unmet ? `, batch ${unmet.batch}'s checksum due at tick ${unmet.tick} unmet by then${unmet.line ? ` ${unmet.line}` : ''}` : '';
  return `${why}${due}${apart ? `, the worlds already apart between ticks ${apart[0]} and ${apart[1]}` : ''}`;
}

/**
 * An act the replay waits for that never began (HOR-7484): the run's own refusal where the replay has played the acts
 * before it and the job's own commands left her where no act begins (she died in the act before, or stands in a
 * screen, the camp, a town: any state but play or a load) while the replay still had time; an error where it may be
 * ours (no act played yet: the boot; the time run out; the act still loading or its monsters not in; in play with no
 * log; an end the game called that a page may cause). A forged act's tail that leaves her in a screen made the next
 * act's wait an error, never held against the run. `state`: the game's, 'loading' while the act's director isn't ready.
 */
export function actNeverBegan(n: number, at: { played: boolean; timedOut: boolean; state: string; end: string | null }): { parted: string } | { error: string } {
  if (at.end) {
    const why = `act ${n} never began: the run ended (${at.end})`;
    return at.played && at.end === 'death' ? { parted: why } : { error: why };
  }
  const why = `act ${n} never began`;
  return at.played && !at.timedOut && at.state !== 'loading' && at.state !== 'playing' ? { parted: `${why}: the run's turns left her in '${at.state}'` } : { error: why };
}

export interface PlayOptions {
  /** Real ms the play may take before it gives up (not a verdict). */
  timeout?: number;
  /**
   * The page never drawn (HOR-8012, src/game/drawless.ts stopDrawing, before its game is built): what only the drawing
   * needs left out. The replay worker's (worker.ts); a page in a real browser (chrome/page.ts) draws.
   */
  drawless?: boolean;
}

/**
 * The commit this simulation is (HOR-7802): the stamp bundle.ts makeBuild puts in a build's simulation, else this
 * checkout's HEAD; null where neither says (no stamp, no git). D2S_REPLAY_ANY_BUILD=1 (a diagnosis): none, so a run from
 * another build is played all the same.
 */
export function simulationCommit(root = fileURLToPath(new URL('../..', import.meta.url))): string | null {
  if (process.env.D2S_REPLAY_ANY_BUILD) return null;
  const stamp = `${root}tools/replay/sim.json`;
  try {
    if (existsSync(stamp)) return (JSON.parse(readFileSync(stamp, 'utf8')) as { commit?: string }).commit ?? null;
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
}

/**
 * The run's own build's rules for a logged re-draft (redraft.ts, HOR-9367): its saveActions.ts commit and redraftSteps.ts
 * redraftsAfter, where its page has them and the redraftKept and redrafting its start calls (Game.ts); null on a build
 * before them (HOR-7599), whose re-draft no log holds.
 */
async function redraftRules(l: Loader, game: { redraftKept?: unknown; redrafting?: unknown }): Promise<RedraftRules | null> {
  if (typeof game.redraftKept !== 'function' || typeof game.redrafting !== 'function') return null;
  try {
    const { commit } = (await l.load('/src/game/saveActions.ts')) as Partial<RedraftRules>;
    const { redraftsAfter } = (await l.load('/src/game/redraftSteps.ts')) as Partial<RedraftRules>;
    return typeof commit === 'function' && typeof redraftsAfter === 'function' ? { commit, redraftsAfter } : null;
  } catch {
    return null;
  }
}

/** Plays `job` in a fresh page of `l`'s game (the module's header). */
export async function replayJob(l: Loader, job: ReplayJob, { timeout = job.timeout ?? 600_000, drawless = false }: PlayOptions = {}): Promise<ReplayVerdict> {
  const started = Date.now();
  const verdict: ReplayVerdict = { v: JOB_VERSION, id: job.id, parted: null, agreed: [], died: null, items: {}, lastHeld: true, gold: 0, xp: 0, ticks: 0, seconds: 0, bootSeconds: 0, maxRssMB: 0 };
  /**
   * D2S_BENCH_PARTS (HOR-7989, benchmark.ts): where the replay's time goes, into the verdict's `parts`: each act's ticks,
   * wall seconds and the game's own step (`sim`), and the seconds in checksums, in noting items and in the page's timers.
   */
  // The real clock: the page's own performance.now() is its virtual one (headless/env.ts), which ticks as play sleeps.
  const realNow = () => Number(process.hrtime.bigint()) / 1e6;
  const bench = process.env.D2S_BENCH_PARTS ? { acts: [] as { act: number; ticks: number; seconds: number; sim: number; began: number }[], checksum: 0, items: 0, timers: 0 } : null;
  const benchParts = () =>
    bench && {
      parts: {
        acts: bench.acts.map(({ began, ...a }) => ({ ...a, seconds: a.seconds || (realNow() - began) / 1000 })),
        checksum: bench.checksum,
        items: bench.items,
        timers: bench.timers,
      },
    };
  /**
   * D2S_REPLAY_SLOW=<factor> (a measure only, check.ts --replay-slow, HOR-8168): every tick's work taken `factor` times as
   * long, as on a machine that much slower (the replay box against this one). Spun on the real clock after the tick, so
   * nothing that plays, nor the page's own clock, sees it.
   */
  const slow = Math.max(1, Number(process.env.D2S_REPLAY_SLOW) || 1);
  const slowDown = (since: number) => {
    if (slow <= 1) return;
    for (const until = realNow() + (realNow() - since) * (slow - 1); realNow() < until; );
  };
  const done = (extra: Partial<ReplayVerdict> = {}) => ({ ...verdict, ...extra, ...benchParts(), seconds: (Date.now() - started) / 1000 - verdict.bootSeconds, maxRssMB: Math.round(process.resourceUsage().maxRSS / 1024) });
  const first = firstHeader(job) as { view?: { halfW: number; halfH: number }; field?: string; lockstep?: boolean; start?: { autoStats?: boolean; endPull?: false; openChests?: false; trade?: false }; act?: number } | null;
  if (!first?.view || !first.field) return done({ error: 'the run sent no header for its first act' });
  // A run from another build's page (HOR-7802): no replay of this simulation can judge it, so it's said unplayable, held
  // "being checked" against no one (online/src/replays.ts), never refused.
  const other = otherBuild(job, simulationCommit());
  if (other) return done({ error: other, unplayable: 'build', agreed: [] });
  const start = JSON.parse(job.start) as Record<string, any>;
  // The page as the player's online page opened: in the camp, its mode's save in memory, AUTO STATS and PULL LOOT as
  // the act began.
  const storage: Record<string, string> = { [CAMP_AFTER_RELOAD]: job.mode, ...(first.start?.autoStats && { [AUTO_STATS]: '1' }), ...(first.start?.endPull === false && { [END_PULL]: '0' }), ...(first.start?.openChests === false && { [OPEN_CHESTS]: '0' }) };
  const query = `?field=${encodeURIComponent(first.field)}&view=${first.view.halfW}x${first.view.halfH}${first.lockstep ? '&lockstep' : ''}`;
  const booted = await boot(l, {
    query,
    seed: job.seed,
    storage,
    before: async (load) => {
      const { useSaveStore } = await load('/src/game/meta.ts');
      const { fixOnline } = await load('/src/game/saveMode.ts');
      if (!fixOnline(job.mode)) throw new Error("the page's mode couldn't be fixed");
      useSaveStore({ load: () => start, write: () => {} });
      // What only the live page needs, left out (HOR-7535): its sounds, and the game data's hash worked out again (the
      // job's sim pack is named by it); and, where asked, the drawing (HOR-8012). None reaches what plays: replay.md,
      // "The cost of one replay".
      (await load('/src/game/audio.ts')).silence();
      (await load('/src/game/dataHash.ts')).knownDataHash(job.data);
      if (drawless) (await load('/src/game/drawless.ts')).stopDrawing();
    },
  });
  verdict.bootSeconds = (Date.now() - started) / 1000;
  const g = globalThis as any;
  const { TICK } = await l.load('/src/game/config.ts');
  const { readTurns } = await l.load('/src/game/inputLog.ts');
  const { kitFor } = await l.load('/src/game/classes/index.ts');
  const { itemsOf, heroGrowth, progressOf, marksOf } = await l.load('/src/game/online/runPatch.ts');
  const { minionsOf } = await l.load('/src/game/minions.ts');
  const { bodiesOf } = await l.load('/src/game/summonBodies.ts');
  const { sumStates } = await l.load('/src/game/checksum.ts');
  const { activePad } = await l.load('/src/game/padControl.ts');
  const { redraftBuild, redraftTarget } = await l.load('/src/game/meta.ts');
  const { redraftChoices } = await l.load('/src/game/upgrades.ts');
  /**
   * Whether the start re-drafts `kit`'s hero before its first act (Game.ts startAt, redraftKept, runRedraftDue): her bank
   * owing picks for a start, in the slots of the difficulty it plays (a tier's Hell's), or her saved run for CONTINUE;
   * with cards to offer (with none, the game draws none and goes on).
   */
  const owesRedraft = (save: unknown, kit: { id: string }, onRun: boolean) => {
    const begin = waypointStart(job, start) as { difficulty?: string };
    const target = redraftTarget(save, kit.id, onRun, onRun ? undefined : (begin.difficulty ?? 'hell'));
    const owed = target?.hero.run.redraft ?? 0;
    if (!target || owed <= 0 || target.onRun !== onRun) return false;
    return redraftChoices(redraftBuild(save, kit, target.hero, target.playing), owed, target.playing).length > 0;
  };
  const read = actsOf(job, readTurns);
  if ('parted' in read) return done({ parted: read.parted });
  /** A player's replay (HOR-8447): the run's ticks whose world's checksum the verdict's `sums` names. None in a box's job. */
  const sumsAt = new Set(job.sumsAt ?? []);
  const { acts } = read;
  const itemsIn = (save: unknown) => [...(itemsOf(save) as Map<string, { item: unknown }>)].map(([id, { item }]) => [id, item] as [string, unknown]);
  const notes = new ItemNotes(itemsIn(start));
  const heard: Heard = { end: null, endTick: null, lastBosses: [], codexes: [] };
  /** The run's ticks the replay has stepped. */
  let runTicks = 0;
  // The replay's own checksums at its batches' trails' ticks (HOR-8849), where the job carries any: a box's.
  const trailed = job.batches.some((b) => b.trail) ? new Map<number, number>() : null;
  // And its own opening steps (HOR-9268) at its batches' steps' ticks, where the job carries any: a box's.
  const opened = job.batches.some((b) => b.steps) ? new Map<number, number[]>() : null;
  const { page } = booted;
  const over = () => Date.now() - started > timeout;

  /** Her items changed since she last held them, into the verdict (ItemNotes). */
  const noteItems = async (save: unknown) => {
    const since = bench ? realNow() : 0;
    await notes.note(itemsIn(save), verdict.items, (item) => realTime(itemHash(item)));
    if (bench) bench.items += (realNow() - since) / 1000;
  };

  let error: string | undefined;
  /** A start no replay can play (ReplayVerdict `unplayable`). */
  let unplayable: string | undefined;
  /** Why, where it's said otherwise than the start's re-draft no replay plays. */
  let unplayableWhy: string | undefined;
  /** Its start's logged re-draft left open or broken by another action (ReplayVerdict.redraftDodge, HOR-9367). */
  let redraftDodge = false;
  /** D2S_TRACE_SUMS (a path prefix): the world's checksum before every tick, to set beside the recording's. */
  const traced: string[] | null = process.env.D2S_TRACE_SUMS ? [] : null;
  await booted.play(async () => {
    // A boot that never opens the camp says so (BootError): the job's error, which the queue tries again (HOR-7457).
    await waitForCamp(l, booted, "the replay's page never opened its camp");
    const game = g.game;
    game.app.ticker.stop();
    // Nor a pad read at every frame: there's none, and the turns are the log's (HOR-7535).
    activePad()?.stop();
    // Node's stand-in DOM has no class list to say the Quest Log is shut (framerate.ts).
    Object.defineProperty(game.hud, 'questLogOpen', { get: () => false });
    if (first.start?.trade === false) game.walkUpTrade = false;
    // A live page counts for Cain's quests: no dev build, no play-changing parameter (quests.ts cleanPage). Its view and
    // field were read as the page loaded; its address is a plain one from now on.
    game.harnessCounts = true;
    // In a real browser's page (chrome/page.ts) the address is the page's own: set, it would navigate away.
    if (g.__replayInBrowser) history.replaceState(null, '', location.pathname);
    else g.location = new URL('http://localhost/');
    // The run: the stand-in for its OnlineRun, then the waypoint's start as the ticket says.
    game.onlineRun = standInRun(job, () => runTicks, heard, trailed, opened);
    game.onlineReady = true;
    // What she took at a smith's window mid-run rolls with the server's seeds (Game.ts replayAct).
    game.replaySeeds = [...(job.actions ?? [])];
    // Where each roll's wait ended, from the run's own marks once its build logs them (HOR-8421, Game.ts replayMarked).
    game.replaySeedMarks = marksSeeds(acts, job.acts.map((a) => a.tail));
    const kit = kitFor(job.cls);
    if (!kit) throw new Error(`no class ${job.cls}`);
    const begin = waypointStart(job, start);
    // A run started on a build before HOR-8160 names the offer it turned into a set's uber: the row it was, on a page
    // that has them (cowLevel.ts legacyRow; a page before has none, and turns it as it did).
    const { legacyRow } = (await l.load('/src/game/cowLevel.ts')) as { legacyRow?: (save: unknown, cls: string, offer: number) => number };
    if (begin.kind === 'terror' && legacyOffer(job) && typeof legacyRow === 'function') begin.offer = legacyRow(start, job.cls, begin.offer as number);
    // Akara's re-draft at the start (HOR-7600): online its hands and cards are the server's save actions (HOR-7599), and
    // one taken after the run's ticket (a saved run the start banked, picks a re-draft before it left owed) is kept with
    // the run, each step's seed with it: played here as the server applied them (redraft.ts, HOR-9367), so the run starts
    // from the hero the steps made and its batches are proven or refused as any run's. Said unplayable before (1,483 runs
    // on live by 12 Dec), and a gear run said so held every board place wearing its items for good. Where the start save
    // owes one and none is logged: a page before HOR-7599 picked on cards no log holds, and no replay can (`unplayable`),
    // unless the page never re-drafted (HOR-8148, start.ts redraftStart): death's PLAY AGAIN started her as she stood,
    // the picks still owed, and so does the replay (startRun, as Game.ts playAgain).
    // Her start's re-draft logged as the run's first actions (redraft.ts startRedraftLogged): the page's own start decides
    // whether it re-drafts her, after banking a saved run (Game.ts startAt), and where it does, her steps are played there
    // (redraftAsLogged). Its review's point: read off the start save before the bank, a banked run's owed re-draft was
    // never seen, and the page's offline cards waited till the replay gave up. Else, where the start save owes one:
    // PLAY AGAIN's (asThePage) or none logged (unplayable), as before.
    const logged = startRedraftLogged(job.actions, job.cls, begin.kind, job.redraftHeld);
    // Only on a build that has the re-draft's steps (redraftSteps.ts) and the page's own redraftKept to stand in for.
    const rules = logged ? await redraftRules(l, game) : null;
    const owes = logged ? null : owesRedraft(game.save, kit, begin.kind === 'continue') ? redraftStart(begin.kind, job.actions, job.cls, job.redraftHeld) : null;
    if (owes === 'unplayable' || (logged && !rules)) {
      unplayable = 'redraft';
      return;
    }
    // What she had reached and the marks she held as the run started, read before the start changes the page's save,
    // which is `start` itself (HOR-7802: a new Terror offer taken over a tier run left by SAVE AND EXIT costs that run a
    // tier death first, terror.ts tierLost, so the save's open tier fell by one before it was read, and every such honest
    // run was refused, "open 36 claimed, 35 replayed": its first batch still held the tier the run started with).
    const before = JSON.parse(job.start) as Record<string, any>;
    if (owes === 'asThePage') game.startRun(kit, (begin as { difficulty: string }).difficulty);
    else if (logged && rules) {
      const restore = redraftAsLogged(game, rules, (why, dodge) => {
        unplayable = 'redraft';
        unplayableWhy = `the run's start re-drafts her before its first act, and its logged steps don't make it: ${why}`;
        redraftDodge = dodge === true;
      }, job.redraftHeld, job.cls);
      try {
        game.startAt(kit, begin);
      } finally {
        restore();
      }
      if (unplayable) return;
    } else game.startAt(kit, begin);
    // Gold and experience gained, counted as the batches count them: each rise, never a fall (a smith's sale mid-run).
    let gold = typeof start.gold === 'number' ? start.gold : 0;
    const xp = new ExperienceCount(heroGrowth(start, job.cls));
    // What she has reached, the most seen (runPatch.ts progressOf): the start save's, then each checkpoint's.
    const reach: Record<string, number> = { ...progressOf(before, job.cls) };
    verdict.reach = reach;
    // The marks her save held (HOR-7598, runPatch.ts marksOf): the start save's, then each checkpoint's and command's.
    const marks = new Set<string>(marksOf(before, job.cls));
    verdict.marks = [];
    // The class's Siege best as the run started (HOR-8155): a best its game writes is one that differs from it.
    const startBest = JSON.stringify(siegeBestOf(before, job.cls));
    const tally = () => {
      // The saved run as the live game's checkpoint keeps it (runSave.ts tick, on its page's frames): her experience
      // as the save holds it is what the batches' changes claimed.
      game.checkpointRun?.();
      const save = game.save;
      // Her gold as she carries it (Game.carriedGold: the bank and the run's gold not in it yet), not the bank alone:
      // the live game banks the run's gold at moments no log holds (SAVE AND EXIT, the page hidden), and its batches
      // claim it there; counted together, banking moves nothing (HOR-7090: every run left by SAVE AND EXIT with gold
      // found was refused, "gold claimed, 0 replayed").
      const nowGold = typeof game.carriedGold === 'function' ? game.carriedGold() : typeof save.gold === 'number' ? save.gold : 0;
      if (nowGold > gold) verdict.gold += nowGold - gold;
      gold = nowGold;
      xp.see(heroGrowth(save, job.cls), typeof game.bankableXp === 'function' ? game.bankableXp() : null);
      verdict.xp = xp.gained;
      for (const [k, v] of Object.entries(progressOf(save, job.cls) as Record<string, number>)) reach[k] = Math.max(reach[k] ?? -Infinity, v);
      for (const mark of marksOf(save, job.cls) as string[]) marks.add(mark);
      verdict.marks = [...marks];
      // A run of The Siege's place (HOR-8155), as Game.siegeRecord writes it as its best: judged against the best its
      // batches wrote (replayJob.ts judge).
      const place = siegeReached(game.world);
      if (place) verdict.siege = mostSiege(verdict.siege, place);
      // And the best its own game wrote as the run ended, should its world have gone by the next reading: the same place,
      // read where the run wrote it. Never the start save's own best, an older run's.
      const written = siegeBestOf(save, job.cls);
      if (written && verdict.siege && JSON.stringify(written) !== startBest) verdict.siege = mostSiege(verdict.siege, written);
    };

    for (const [n, act] of [...acts.entries()].sort((a, b) => a[0] - b[0])) {
      for (let w = 0; !(game.inputLog && game.state === 'playing' && !game.actHeld()); w++) {
        if (w > 4000 || over() || heard.end) {
          // Once an act has played, an act its own inputs never reach is the run's refusal (HOR-7484).
          const state = game.state === 'playing' && game.actHeld() ? 'loading' : game.state;
          const never = actNeverBegan(n, { played: runTicks > 0 || verdict.agreed.length > 0, timedOut: over(), state, end: heard.end });
          if ('error' in never) throw new Error(never.error);
          verdict.parted = { act: n, tick: runTicks, why: never.parted };
          return;
        }
        await page.sleep(50);
      }
      const runFrom = act.from < 0 ? runTicks : act.from;
      runTicks = runFrom;
      const timed = bench ? { act: n, ticks: 0, seconds: 0, sim: 0, began: realNow() } : null;
      if (timed) bench!.acts.push(timed);
      const checks = new Checkpoints(act.checks);
      const { pending } = checks;
      /**
       * A refusal that isn't a checksum's: a command the replay couldn't do, a tick it stands in a screen for. Said with
       * what had already gone wrong by then (refusalAfter; HOR-9300, HOR-9034: a smith's window the page alone opened, a
       * pick the replay's hero never levelled for, each after the worlds had parted): a checkpoint due by then its world
       * hadn't met, its window still open, and where the page's trail says the worlds had parted, the stretch, with
       * `parted.window`. The refusal is the same.
       */
      const parts = (tick: number, why: string) => {
        // Every checkpoint met is gone from `pending` (Checkpoints.meet), so one due by now is one this world never met.
        const due = pending[0] && pending[0].tick <= tick ? pending[0] : null;
        const differs = due && checks.differs(due);
        const unmet = due && { batch: due.batch.n, tick: runFrom + due.tick, line: differs ? differsLine(differs) : '' };
        const apart = trailed && trailApart(job.batches.filter((b) => b.act === n), trailed, runFrom, runFrom + tick);
        verdict.parted = { act: n, tick: runFrom + tick, why: refusalAfter(why, { unmet, apart }), ...(apart && { window: apart }) };
      };
      /**
       * A checkpoint never met, named with what differed from its batch's check at the moment closest to it (HOR-8070,
       * batchCheck.ts): its parts and numbers, "the world's checksum differs from batch 42's (monsters; gold 1203 sent,
       * 1180 replayed)". A batch from before it carries none, and is named as ever.
       */
      const partsAt = (due: (typeof pending)[number], why: string) => {
        const differs = checks.differs(due);
        const line = differs ? differsLine(differs) : '';
        // Where the page's world and the replay's parted inside the batch (HOR-8849): before the bracket, which the
        // moderation log's readers take whole (why.ts).
        const window = trailed && trailWindow(job.batches.filter((b) => b.act === n), trailed, runFrom, runFrom + due.tick);
        // And the first part and 10-tick step of the act's opening that differ (HOR-9268), where its batches carry them:
        // said after the stretch, before the bracket. Read only here, where a checkpoint has parted: it refuses nothing.
        const apart = opened && stepsApart(job.batches.filter((b) => b.act === n), opened, runFrom + due.tick);
        const said = `${window ? `${why}, apart between ticks ${window[0]} and ${window[1]}` : why}${apart ? stepsLine(apart, runFrom) : ''}`;
        verdict.parted = { act: n, tick: runFrom + due.tick, why: line ? `${said} ${line}` : said, ...(differs && { parts: differs.parts }), ...(window && { window }), ...(apart && { steps: apart }) };
      };
      // The game's own parts and numbers, as its batches say them (Game.batchCheck); none in a build from before it.
      // With every sub-hash (HOR-8019, subCheck.ts `end`): a run's end batch carries those of every part, and a batch that
      // carries fewer is set against those it carries (batchCheck.ts checkDiffers).
      const look = typeof game.batchCheck === 'function' ? () => game.batchCheck(game.world, true) as BatchCheck : undefined;
      /** Sets the world against the checkpoints due now; false once one can no longer be met. */
      const check = async (tick: number): Promise<boolean> => {
        const sum = () => {
          const since = bench ? realNow() : 0;
          const all = game.worldSum().all;
          if (bench) bench.checksum += (realNow() - since) / 1000;
          return all;
        };
        const missed = await checks.meet(tick, sum, async () => {
          // Her life as the batch went (HOR-7465): a Hardcore tail's verdict says how she stood as the server last
          // heard of her, so a silent end at low life is counted.
          const hero = game.world?.player;
          if (hero && hero.maxLife > 0) verdict.life = Math.max(0, Math.min(1, hero.life / hero.maxLife));
          tally();
          await noteItems(game.save);
        }, look);
        if (!missed) return true;
        partsAt(missed, `the world's checksum differs from batch ${missed.batch.n}'s`);
        return false;
      };
      if (!(await check(0))) return;
      for (let t = 0; t < act.turns.length; t++) {
        if (over()) throw new Error('the replay took too long');
        const tickBegan = slow > 1 ? realNow() : 0;
        const turn = act.turns[t];
        for (const c of turn.commands ?? []) {
          try {
            game.replayCommand(c);
          } catch (e) {
            parts(t, `a command failed: ${(e as Error).message}`);
            return;
          }
          // Her gold and experience counted at once: a smith's buy lowers her gold here, and counted only after the next
          // tick, gold picked up in it only made up the fall, never counted as found, and a run claiming it was refused
          // ("2487 gold claimed, 2478 replayed", HOR-7457).
          tally();
          // Between two of a tick's commands the run stood still: a batch may have gone there, set against the world the
          // command left before anything awaits (Checkpoints.meet, HOR-7724). And what a command does to her items (a
          // move, a gamble) is what a batch's claims may name.
          if (!(await check(t))) return;
          await noteItems(game.save);
        }
        for (let w = 0; game.actHeld(); w++) {
          if (w > 2400) throw new Error("the act's first monsters never came");
          await page.sleep(50);
        }
        if (game.state !== 'playing') {
          // Her death in a Hardcore tail is what the tail's replay is for: the tail's ticks past it are the device's.
          if (heard.end === 'death' && act.tailFrom !== null && t >= act.tailFrom && !pending.length) break;
          parts(t, `the run steps a tick where the replay stands in '${game.state}'`);
          return;
        }
        if (traced) traced.push(traceLine(game, game.worldSum(), [turn.intent, turn.commands ?? []], [...minionsOf(game.world, undefined, true), ...bodiesOf(game.world)], process.env.D2S_TRACE_FULL ? sumStates(game.world) : []));
        game.intents.push([turn.intent]);
        const stepped = timed ? realNow() : 0;
        game.update(TICK);
        if (timed) {
          timed.sim += (realNow() - stepped) / 1000;
          timed.ticks++;
        }
        runTicks = runFrom + t + 1;
        // A tick's time on the page's clock, as play gives it (the page's timers run between ticks, as a player's do).
        const slept = bench ? realNow() : 0;
        await page.sleep(TICK * 1000);
        if (bench) bench.timers += (realNow() - slept) / 1000;
        tally();
        // Read where its checkpoint would be read, the world as a batch's checksum takes it (nothing in it makes state).
        if (sumsAt.has(runTicks)) (verdict.sums ??= {})[runTicks] = game.worldSum().all >>> 0;
        if (!(await check(t + 1))) return;
        if (heard.end === 'death' && verdict.died === null) verdict.died = heard.endTick;
        slowDown(tickBegan);
      }
      // What came after the act's last tick: into the portal, out of a smith's window, Baal's ways.
      const tailed = await replayTail(job.acts.find((a) => a.n === n)?.tail ?? [], {
        command: (c) => {
          game.replayCommand(c);
          tally();
        },
        check: () => check(act.turns.length),
        after: () => noteItems(game.save),
      });
      if (tailed === 'parted') return;
      if (tailed) {
        parts(act.turns.length, `a command after the act's last tick failed: ${tailed.failed}`);
        return;
      }
      // Checkpoints still due past the act's last tick: the world as it stands is the last chance to meet them.
      if (pending.length && !(await check(act.turns.length + WINDOW))) return;
      if (pending.length) {
        partsAt(pending[0], `batch ${pending[0].batch.n}'s checksum was never reached`);
        return;
      }
      verdict.agreed.push(n);
      if (timed) timed.seconds = (realNow() - timed.began) / 1000;
      if (heard.end === 'death' && verdict.died === null) verdict.died = heard.endTick;
    }
    await noteItems(game.save);
  }).catch((e: Error) => {
    error = e.message;
  });
  if (traced) writeTrace(`${process.env.D2S_TRACE_SUMS}-${job.run}-replay.json`, traced);
  // And the job, to replay it again by hand (D2S_TRACE_FULL; D2S_KEEP_JOBS, the soak's, to keep a parting's: check.ts).
  if (traced && (process.env.D2S_TRACE_FULL || process.env.D2S_KEEP_JOBS)) writeFileSync(`${process.env.D2S_TRACE_SUMS}-${job.run}-job.json`, JSON.stringify(job));
  if (unplayable) return done({ error: unplayableWhy ?? "the run's start re-drafts her before its first act, and no logged steps of hers make it", unplayable, agreed: [], ...(redraftDodge && { redraftDodge: true }) });
  if (error && !verdict.parted) return done({ error, agreed: [] });
  // What the run's own game did as the replay played it (HOR-7484): the last bosses' falls, the Codexes dropped
  // (HOR-7684), and the end it called.
  return done({ ticks: runTicks, lastBosses: heard.lastBosses, codexes: heard.codexes, ...(heard.end && { end: heard.end, endTick: heard.endTick ?? runTicks }) });
}
