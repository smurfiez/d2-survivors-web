// The game's copy of an online save, kept with the server's (HOR-7088; the design, section 4, "The camp feels instant").
// The server's account object owns the save; the game draws from its copy and sends what the player does as the same
// save actions offline play commits (saveActions.ts), which the server applies with seeds of its own.
//
// - **A move is at once:** an action whose step draws nothing (`ActionResult.drew`: the stash, equipping, selling) gives
//   the same save whatever its seed, so it's committed to the copy at once and sent with the others a few seconds
//   later, or sooner past SEND_AT of them, in one request.
// - **A roll waits for the server's seed:** an action that draws (a gamble, Imbue, Charsi's stock, a potion bought,
//   Larzuk's sockets) is sent at once, with the moves before it, and answered 'pending'; nothing else is taken
//   meanwhile. Its answer gives the seed and stamp the server used; the screen's own handler runs again (`again`) and
//   commits it with them, so the copy makes the same items with the same ids, and says what it got as offline.
// - **An action asked meanwhile waits its turn** (HOR-8018): answered 'pending' too, its handler runs again once the
//   roll before it is settled, in the order they were asked, so no screen has to order its actions by hand (HOR-7956:
//   Akara's re-draft opened behind Cain's hand-over, dropped, froze the camp). Not a press again of the action waiting
//   or one already behind it (a double click), nor a re-draft's step, which acts on a hand about to change.
// - **The copy is checked:** each answer carries the server's save's hash (online/src/saveHash.ts). Once nothing is
//   waiting, the copy's must match; where it doesn't (another extraction's tables rolled otherwise), the save is loaded
//   again, never with a call out (HOR-9155): what the player does meanwhile goes on the server's save once it's in.
// - **A refusal resets the copy** to the server's save, in place, and the screens redraw: a copy that fell behind
//   (another tab or device moved it on), or a step the server refused.
// - **A lost answer is settled first** (HOR-7487): a call whose answer never came is sent again as it was, on the same
//   base, before anything else goes, a run's batch included. The server answers it as it did the first time where it
//   had applied it (account.ts `again`), or applies it now where it never arrived: never `stale`, which loaded the
//   server's save over the copy mid-run and dropped what the run had found since its last batch.
import { SEEN_NOTES, textHash, stableJson } from '../../../online/src/saveHash.ts';
import { DIFFICULTIES, type Difficulty } from '../difficulty.ts';
import { SAVE_VERSION, type Save } from '../meta.ts';
import { apply, commit, type ActionBody, type ActionEnv, type ActionResult } from '../saveActions.ts';
import { redraftsAfter, type OpenRedrafts } from '../redraftSteps.ts';
import { readAction } from './actionCheck.ts';
import { syncWsRunSave, type ActAnswer, type OnlineClient, type OnlineNotice, type ShutLine } from './api.ts';
import { readNotice } from './notice.ts';
import { noteSaveReloaded } from './pageSession.ts';

export type OnlineMode = 'softcore' | 'hardcore';

/** Milliseconds a move waits for others to go with it. */
export const SEND_AFTER_MS = 2500;
/** Moves that go at once, however soon. */
export const SEND_AT = 20;
/** The most a request carries (online/src/account.ts ACTIONS_MOST). */
const ACTIONS_MOST = 64;
/** Tries before the player is told the server can't be reached; the sync goes on trying. */
const TRIES_TOLD = 4;

/** What the sync tells the game. */
export interface SyncHooks {
  /** The copy was made the server's save again, in place (`why`: the refusal, 'stale' or 'differs'): redraw. */
  reset(why: string): void;
  /** An action that waited came in with no handler to run again: the copy changed, redraw. */
  changed(): void;
  /**
   * The server can't be reached (it goes on trying), refuses this build, the session ended or the account is banned,
   * online is shut (`line`, the owner's, where he set one: HOR-7092; `notice`, what the shut answer says of it, an
   * update's times among it: HOR-7716), or the server is full and this page's place lapsed (the cap, HOR-7092).
   */
  trouble(why: 'offline' | 'build' | 'signedOut' | 'banned' | 'closed' | 'full', line?: ShutLine, notice?: OnlineNotice | null): void;
  /**
   * A roll's wait is over (HOR-8421): its seed is in, or the server refused it, and the screen's handler and what was
   * asked behind it run next, at once. Told first, so a run's log marks where (Game.ts `seed`): only from here does the
   * page take an action again, and its replay waits for the mark as the page waited for the server.
   */
  settled?(): void;
  /** The server took what was sent (HOR-8637): the page keeps its copy on the device once it rests (keptCopy.ts). */
  taken?(): void;
}

interface Waiting {
  body: ActionBody;
  env: ActionEnv;
  again?: () => void;
}

/**
 * A re-draft's steps on its hand (HOR-7599): never run behind a roll waiting (HOR-8018), as the hand they were pressed
 * on is the one that roll changes; the step waiting's answer shows the next.
 */
export const ON_A_HAND: ReadonlySet<string> = new Set(['redraftPick', 'redraftBanish', 'redraftReroll', 'redraftSkip', 'redraftDone']);

/**
 * The seen notes (saveHash.ts SEEN_NOTES) the copy keeps as the server's save is made it (OnlineSync.replace,
 * HOR-7969): the camp's screens set them on the copy alone, never as actions nor in a run's batch (runPatch.ts), so the
 * server's save lacks what was seen on this page, and each run's end loaded it back over the copy: the Dark Wanderer's
 * hint after every run. A note seen on either side stays seen: a flag set on either; Akara's ask of each class at the
 * higher difficulty of the two (cainSearch.ts markAsked; her search action writes it on the server too); and the
 * one-hero note owed to a class only while both still owe it (read on the copy, taken out there; a burial takes it
 * out on the server). Each value as `mine` or `theirs` holds it; undefined where neither has one.
 */
export function seenAfter(key: string, mine: unknown, theirs: unknown): unknown {
  const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  if (key === 'oneHeroNote') {
    const due = Object.fromEntries(Object.entries(record(mine)).filter(([cls, owed]) => owed === true && record(theirs)[cls] === true));
    return Object.keys(due).length ? due : undefined;
  }
  if (mine === undefined) return theirs;
  if (theirs === undefined) return mine;
  if (key === 'searchAsked') {
    const rank = (d: unknown) => DIFFICULTIES.indexOf(d as Difficulty);
    const asked: Record<string, unknown> = { ...record(theirs) };
    for (const [cls, d] of Object.entries(record(mine))) if (rank(d) > rank(asked[cls])) asked[cls] = d;
    return asked;
  }
  return mine === true || theirs === true ? true : theirs;
}

/**
 * Whether `save` is from a newer build than this one: its version past the one this build writes (HOR-7766, the online
 * counterpart of HOR-1252). This build can't hold what it doesn't know: its runs write her saved run and bank anew from
 * what they read (resume.ts readSavedRun), and a batch would take the rest out of the server's save (HOR-7765).
 */
export const newerSave = (save: unknown): boolean => {
  const version = (save as { version?: unknown } | null)?.version;
  return typeof version === 'number' && version > SAVE_VERSION;
};

export class OnlineSync {
  /** The save's version as the copy has it (account.ts: the count of its changes). */
  version: number;
  /**
   * The version whose save the copy holds (HOR-8125): `version` but where a run's batch was told the server's save moved
   * on and only made its changes again from it (run.ts, `differs`, `behind`), the copy left as it was. What a camp action
   * the server applied after it changed, the copy doesn't hold: a batch says it (Batch.builtOn).
   */
  held: number;
  /** Moves committed to the copy, not sent yet. */
  private queue: ActionBody[] = [];
  /** The env each queued move was committed with, in step with `queue`. */
  private queueEnvs: ActionEnv[] = [];
  /** A roll sent, waiting for its seed. */
  private waiting: Waiting | null = null;
  /** The handlers of actions asked while the roll waited (HOR-8018), each run again once it's settled, in order. */
  private behind: { key: string; again: () => void }[] = [];
  /** A roll's seed come back, for its handler to commit with as it runs again. */
  private ready: { key: string; seed: number; stamp: number; hash: string } | null = null;
  private sending: Promise<void> | null = null;
  /**
   * The server's save being loaded again (reload, HOR-9155): no call goes while it's out, and it goes once the call out
   * has its answer. Out together, the Worker's hops can deliver them in either order: a temper the server took before the
   * load came back in the load's save and then went on the copy again as its own answer came (a differs, another load,
   * and so on while the player pressed on), and a load the server read before a call put its older save and version over
   * that call's answer (the next call `stale`).
   */
  private loading: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;
  /** Calls in a row the server turned away unapplied (a session gone, online shut, an old build), HOR-7484. */
  private turnedAway = 0;
  /**
   * The call sent with no answer back (HOR-7487): its moves, their bases, whether the roll waiting went with them, and
   * the version it was sent on. It goes again as it was before anything else, and nothing moves the save's version on
   * meanwhile (a run's batch is held back: `unsettled`), so the server can tell it's the same call and say what it did.
   */
  private unsure: { moves: ActionBody[]; envs: ActionEnv[]; bases: OnlineSync['bases']; withWaiting: boolean; base: number } | null = null;
  /** The moves of the call on its way now (flush), till its answer. */
  private inFlight: ActionBody[] = [];
  /** A run's batch in flight (run.ts): no action goes till it's answered, as it moves the save's version on. */
  private gate: Promise<unknown> | null = null;
  /**
   * An online run under way (run.ts, HOR-7089): the copy holds what the run did since its last batch, so it isn't
   * checked against the server's hash, and every action the server applies is told to the run, which keeps the save
   * the server confirmed in step with it.
   */
  run: {
    /** The run's id (its ticket's): each call made during it names it, and the server takes no other while it's open (HOR-7601). */
    id?: string;
    applied(actions: ActionBody[], applied: { seed: number; stamp: number }[], envs?: ActionEnv[], serverHash?: string): void;
    replaced(save: Save, version: number): void;
    /** The run's batch sent now and answered (HOR-7090): the server's save brought to pendingBase before what waits goes. */
    batchNow?(): Promise<void>;
    /** Whether `save` isn't the save the server holds now, as the run knows it (its confirmed save). */
    behind?(save: Save): boolean;
  } | null = null;
  /**
   * During a run (HOR-7090), each move waiting with the copy as it stood just before it (`save`), and the copy's JSON just
   * after it (`after`); `split` where the run wrote the copy between it and the move before (an item picked up or
   * dropped, gold, experience: what a batch carries, never an action). The server must hold a move's `save` as the move
   * reaches it: the run's batch brings it there first (pendingBase), and a split starts a request of its own. Sent ahead
   * of the run's own changes, a move refused there (a pick-up after a drop: her hand still full on the server) put the
   * server's save back over the copy, and what she'd dropped came back to her bag while it lay on the floor.
   */
  private bases: ({ save: Save; after: string; split: boolean; version: number } | null)[] = [];
  /** The copy as the roll waiting now was asked for, during a run: the server must hold it as the roll goes. */
  private waitingBase: Save | null = null;
  /** The save version `waitingBase` was taken at (HOR-8125, pendingVersion). */
  private waitingVersion = 0;
  /** The base a run's batch was last asked for (flush), how often, and when it's asked for again (performance.now). */
  private batchedFor: Save | null = null;
  private batchTries = 0;
  private batchAgainAt = 0;

  /**
   * During a run, the save the server must hold before what waits next can go (the first move's base, or the roll's), or
   * null: the run's batch carries it (run.ts post) in place of the copy, whose changes since are the moves' own.
   */
  pendingBase(): Save | null {
    if (!this.run) return null;
    const unsure = this.unsure;
    if (unsure) return unsure.bases[0]?.save ?? (unsure.withWaiting ? this.waitingBase : null);
    if (this.queue.length) return this.bases[0]?.save ?? null;
    return this.waiting ? this.waitingBase : null;
  }

  /**
   * The save version pendingBase was taken at (HOR-8125): what the server had applied of the camp's actions as that copy
   * stood. A run's batch carries it with the copy (run.ts post, Batch.builtOn), and an action the server applied after it
   * is one the copy doesn't hold: the server keeps the item that action changed as it holds it. The copy itself
   * (`save`) is at `held`.
   */
  pendingVersion(): number {
    if (!this.run) return this.held;
    const unsure = this.unsure;
    if (unsure) return unsure.bases[0]?.version ?? (unsure.withWaiting && this.waitingBase ? this.waitingVersion : this.held);
    if (this.queue.length) return this.bases[0]?.version ?? this.held;
    return this.waiting && this.waitingBase ? this.waitingVersion : this.held;
  }

  /**
   * Akara's re-drafts open, a hero's each (HOR-7599, redraftSteps.ts), as the server holds them: from the save's load (a
   * reload mid re-draft resumes it), then each step's answer. Every action is applied with them (ActionEnv.redrafts); while
   * one is open the copy's hash isn't checked against the server's.
   */
  redrafts: OpenRedrafts = {};

  /** `env` with the re-drafts open now. */
  private withRedraft(env: ActionEnv): ActionEnv {
    return { ...env, redrafts: this.redrafts };
  }

  /** What a committed action left open of a re-draft, where it was one of its steps. */
  private took(result: ActionResult, body: ActionBody): ActionResult {
    if (result.ok && result.done.redraft !== undefined && 'cls' in body) this.redrafts = redraftsAfter(this.redrafts, body.cls, result.done.redraft);
    return result;
  }

  private readonly client: OnlineClient;
  readonly mode: OnlineMode;
  /** The game's copy: the very object the game holds, changed in place. */
  readonly save: Save;
  private readonly hooks: SyncHooks;

  /**
   * The server's save is from a newer build (newerSave, HOR-7766): online play stops here, nothing goes from this page
   * (no action, no batch, no run's ticket), and the game says a new build is out with its RELOAD. Set as the page opens
   * on one (the game says so once its hooks are in, Game.ts onlineHooks) or as a reset meets one (`replace`).
   */
  newer: boolean;

  constructor(client: OnlineClient, mode: OnlineMode, save: Save, version: number, hooks: SyncHooks) {
    this.client = client;
    this.mode = mode;
    this.save = save;
    this.version = this.held = version;
    this.hooks = hooks;
    this.newer = newerSave(save);
  }

  /** Whether anything is waiting to go or to come back. */
  get busy() {
    return !!(this.queue.length || this.waiting || this.sending || this.unsure || this.loading);
  }

  /** Whether a call's answer was lost and the server hasn't said yet whether it applied it: no batch goes meanwhile. */
  get unsettled() {
    return !!this.unsure;
  }

  /** Whether a roll waits for the server's seed: every other action is answered 'pending' meanwhile (the Forge, HOR-7092). */
  get rolling() {
    return !!this.waiting;
  }

  /**
   * `body` on the copy, as offline's commit: at once for a move, 'pending' for a roll until the server's seed is in
   * (then `again`, the screen's handler, runs and commits it). A refusal is the step's own, nothing sent.
   */
  act(body: ActionBody, env: ActionEnv = {}, again?: () => void): ActionResult {
    // A newer build's save (HOR-7766): nothing goes, as a roll that never comes back; the popup says why.
    if (this.newer) return { ok: false, save: this.save, error: 'pending' };
    const read = readAction(body);
    if (!read) return { ok: false, save: this.save, error: 'rule' };
    const key = stableJson(read);
    const ready = this.ready;
    if (ready && ready.key === key) {
      this.ready = null;
      const result = this.took(commit(this.save, { ...read, seed: ready.seed, stamp: ready.stamp }, this.withRedraft(env)), read);
      if (result.ok) syncWsRunSave(this.save);
      this.check(ready.hash);
      return result;
    }
    if (this.waiting) {
      this.wait(key, read.kind, again);
      return { ok: false, save: this.save, error: 'pending' };
    }
    const probe = apply(this.save, { ...read, seed: 0 }, this.withRedraft(env));
    if (!probe.ok) return probe;
    if (!probe.drew) {
      const before = this.run ? stableJson(this.save) : null;
      const base = this.run ? structuredClone(this.save) : null;
      const result = this.took(commit(this.save, { ...read, seed: 0 }, this.withRedraft(env)), read);
      if (result.ok && !result.done.same) {
        const last = this.bases[this.bases.length - 1] ?? this.unsure?.bases[this.unsure.bases.length - 1];
        this.bases.push(base && { save: base, after: stableJson(this.save), split: !!last && last.after !== before, version: this.held });
        this.queue.push(read);
        this.queueEnvs.push(env);
        this.schedule(this.queue.length >= SEND_AT ? 0 : SEND_AFTER_MS);
      }
      return result;
    }
    this.waiting = { body: read, env, again };
    this.waitingBase = this.run ? structuredClone(this.save) : null;
    this.waitingVersion = this.held;
    void this.flush();
    return { ok: false, save: this.save, error: 'pending' };
  }

  /**
   * An action asked while a roll waits (HOR-8018): its handler kept to run again once the roll is settled (runBehind), but
   * a press again of what waits or is already behind, and a re-draft's step on its hand (ON_A_HAND).
   */
  private wait(key: string, kind: string, again?: () => void) {
    if (!again || ON_A_HAND.has(kind)) return;
    if (key === stableJson(this.waiting!.body) || this.behind.some((b) => b.key === key)) return;
    this.behind.push({ key, again });
  }

  /**
   * The handlers kept behind a roll now settled (HOR-8018), in the order they were asked: each acts again on the copy as
   * it stands, the first roll among them waiting in turn and the rest behind it again.
   */
  private runBehind() {
    const behind = this.behind.splice(0);
    let thrown: unknown = null;
    for (const { again } of behind) {
      try {
        again();
      } catch (error) {
        thrown ??= error;
      }
    }
    if (thrown) throw thrown;
  }

  /**
   * `body` (a run's batch) with nothing else in flight: every action waiting sent and answered first, and none sent
   * till it's done.
   */
  async exclusive<T>(body: () => Promise<T>): Promise<T> {
    while (this.gate || this.loading) await (this.gate ?? this.loading)!.catch(() => undefined);
    // The moves waiting first, unless a run's batch is to carry the save they were made on (pendingBase): they follow it.
    // A call whose answer was lost isn't waited for here (HOR-7487): the batch is taken now, its checksum with it (a run's
    // end leaves the world as it goes), and run.ts holds it back while the call is unsettled.
    for (let tries = 0; ((this.queue.length && !this.pendingBase()) || this.sending) && tries < 8; tries++) await this.flush();
    const turn = body();
    this.gate = turn;
    try {
      return await turn;
    } finally {
      this.gate = null;
      if (this.queue.length || this.waiting) this.schedule(0);
    }
  }

  /** Sends what's waiting now (a page hiding: `keepalive`, so the request outlives it). */
  flush(keepalive = false): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.newer) return Promise.resolve();
    if (this.sending) return this.sending;
    // Nothing goes while the server's save is being loaded again (HOR-9155): what waits goes on it once it's here.
    if (this.loading) {
      const loading = this.loading;
      return loading.then(
        () => this.flush(keepalive),
        () => this.flush(keepalive),
      );
    }
    if (this.gate) {
      const gate = this.gate;
      return gate.then(
        () => this.flush(keepalive),
        () => this.flush(keepalive),
      );
    }
    // A call whose answer was lost goes again first, as it was (HOR-7487): the server holds its base or what it made of it.
    const unsure = this.unsure;
    if (unsure) {
      this.sending = this.send(unsure.moves, unsure.envs, unsure.bases, unsure.withWaiting, keepalive, unsure.base).finally(() => {
        this.sending = null;
        if (this.queue.length || (this.waiting && !this.failures)) this.schedule(0);
      });
      return this.sending;
    }
    // During a run (HOR-7090) what waits goes once the server holds the save it was made on (bases): the run's batch of
    // that save first where the server doesn't, a move or a roll after it (a smith's buy or gamble rolled on her gold
    // and what she found). Then a refusal is the server's own say, its save rightly put back. While the batch can't
    // bring it there (no answer), what waits keeps waiting, asked again later each time: sent anyway, a move naming an
    // item found since was refused and the server's save put back over the copy took the item from her (a body armour
    // she wore, gone on the device and still on her in the run's replay), as a slow or flaky connection had it.
    // Once the run is over (sync.run cleared) it goes to the server's say as anywhere.
    const run = this.run;
    const base = this.pendingBase();
    if (run?.batchNow && base && run.behind?.(base)) {
      if (this.batchedFor !== base) {
        this.batchedFor = base;
        this.batchTries = 0;
        this.batchAgainAt = 0;
      }
      const wait = this.batchAgainAt - performance.now();
      if (wait > 0) {
        this.schedule(wait);
        return Promise.resolve();
      }
      this.batchTries++;
      this.batchAgainAt = performance.now() + Math.min(30_000, 1000 * 2 ** this.batchTries);
      return run
        .batchNow()
        .catch(() => undefined)
        .then(() => {
          if (this.run === run && run.behind?.(base) && this.pendingBase() === base) {
            this.schedule(Math.max(0, this.batchAgainAt - performance.now()));
            return;
          }
          return this.flush(keepalive);
        });
    }
    // A request's moves end before one the run wrote the copy ahead of (split): the server holds its base only after
    // a batch.
    let count = Math.min(ACTIONS_MOST, this.queue.length);
    if (run) for (let i = 1; i < count; i++) if (this.bases[i]?.split) count = i;
    const moves = this.queue.splice(0, count);
    const sentEnvs = this.queueEnvs.splice(0, count);
    const sentBases = this.bases.splice(0, count);
    // During a run a roll goes on its own, once the moves before it have, its base checked as theirs is.
    const withWaiting = !!this.waiting && moves.length < ACTIONS_MOST && this.queue.length === 0 && !(run && moves.length);
    if (!moves.length && !withWaiting) return Promise.resolve();
    this.inFlight = moves;
    this.sending = this.send(moves, sentEnvs, sentBases, withWaiting, keepalive).finally(() => {
      this.sending = null;
      this.inFlight = [];
      if (this.queue.length || (this.waiting && !this.failures)) this.schedule(0);
    });
    return this.sending;
  }

  /**
   * The moves already on the copy that the server hasn't answered yet (HOR-7990): waiting to go, on their way, or sent
   * with no answer. A move is on the copy as it's made (act); a roll is on it only once its seed is in.
   */
  movesUnconfirmed(): ReadonlySet<ActionBody> {
    return new Set([...this.queue, ...this.inFlight, ...(this.unsure?.moves ?? [])]);
  }

  private schedule(ms: number) {
    if (this.timer || this.sending) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, ms);
  }

  private async send(moves: ActionBody[], envs: ActionEnv[], bases: OnlineSync['bases'], withWaiting: boolean, keepalive: boolean, base = this.version) {
    const waiting = withWaiting ? this.waiting : null;
    const answer = await this.client.act(this.mode, base, waiting ? [...moves, waiting.body] : moves, keepalive, this.run?.id);
    if (answer.status === null || (answer.status >= 500 && answer.status !== 503)) {
      // No answer: the server may have applied it or never heard it. The same call goes first next time, as it was, on
      // the same base (unsure), the roll still waiting; tried again, later each time.
      this.unsure = { moves, envs, bases, withWaiting: !!waiting, base };
      this.failures++;
      if (this.failures === TRIES_TOLD) this.hooks.trouble('offline');
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.flush();
      }, Math.min(30_000, 1000 * 2 ** this.failures));
      return;
    }
    // Answered: the server has said what it did with it.
    this.unsure = null;
    this.failures = 0;
    // Turned away before anything was applied (an old build, a session gone, banned, online shut or full): the moves go
    // back first in line, the roll still waiting, and are sent again later, each time later (HOR-7484: they were
    // dropped, and the copy showed moves the server never got until the next load put them back).
    const away = answer.status === 426 ? 'build' : answer.status === 401 || answer.status === 403 ? (answer.body.error === 'banned' ? 'banned' : 'signedOut') : answer.status === 503 ? (answer.body.error === 'full' ? 'full' : 'closed') : null;
    if (away) {
      this.queue.unshift(...moves);
      this.queueEnvs.unshift(...envs);
      this.bases.unshift(...bases);
      if (++this.turnedAway === 1) {
        if (away === 'closed') this.hooks.trouble(away, answer.body.line, readNotice(answer.body, Date.now(), true));
        else this.hooks.trouble(away);
      }
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.flush();
      }, Math.min(60_000, 2000 * 2 ** this.turnedAway));
      return;
    }
    this.turnedAway = 0;
    const body = answer.body as unknown as ActAnswer;
    if (answer.status !== 200 || body.refused) {
      // Refused, or the copy fell behind: the server's save, whole, and nothing of what waited.
      const rolled = !!this.waiting;
      this.waiting = this.waitingBase = null;
      // What was asked behind it goes on the server's save, as the screens redraw on it; a roll's wait over (sent with
      // these moves or not), said first.
      const behind = () => {
        if (rolled) this.hooks.settled?.();
        this.runBehind();
      };
      if (answer.status === 200 && body.save) {
        this.replace(body.save as unknown as Save, body.version, body.refused!.error);
        return behind();
      }
      return this.reload('refused', true).then(behind);
    }
    this.version = this.held = body.version;
    this.hooks.taken?.();
    this.run?.applied(waiting ? [...moves, waiting.body] : moves, body.applied, waiting ? [...envs, waiting.env] : envs, body.hash);
    // The server has applied the moves on the save the WS run mirror's next patch and finish summary start from.
    if (!waiting) syncWsRunSave(this.save);
    if (!waiting) return this.check(body.hash);
    this.waiting = this.waitingBase = null;
    const { seed, stamp } = body.applied[body.applied.length - 1];
    this.ready = { key: stableJson(waiting.body), seed, stamp, hash: body.hash };
    // Its wait over, said before anything comes of it (HOR-8421): a run's log marks it here.
    this.hooks.settled?.();
    // The screen's handler runs again and commits it (act, above), saying what it got as offline does.
    try {
      waiting.again?.();
    } finally {
      // No handler, or one that didn't come back to it: committed here, the server having applied it.
      if (this.ready) {
        this.ready = null;
        this.took(commit(this.save, { ...waiting.body, seed, stamp }, this.withRedraft(waiting.env)), waiting.body);
        syncWsRunSave(this.save);
        this.hooks.changed();
        this.check(body.hash);
      }
      // Then what was asked while it waited, in turn.
      this.runBehind();
    }
  }

  /** The copy against the server's hash, once nothing is waiting: loaded again where they differ. */
  private check(hash: string) {
    // A re-draft open (HOR-7599): checked once it's done.
    // A load already out (HOR-9155) brings the server's save whatever this says.
    if (this.queue.length || this.waiting || this.unsure || this.run || this.loading || Object.keys(this.redrafts).length) return;
    // Taken now, hashed as it comes: a move made meanwhile doesn't change what's compared.
    const text = stableJson(this.save);
    void textHash(text).then((mine) => {
      if (mine !== hash && !this.queue.length && !this.waiting && !this.unsure) void this.reload('differs');
    });
  }

  /**
   * Nothing kept of what the copy holds alone (the Training Ground online, HOR-7092: it keeps nothing, so its page's
   * copy goes back to the server's save as it's left): what waits goes first, then the server's save is read, and the
   * copy made it where they differ. Left as it is where the server can't be read or a move came meanwhile: the next
   * answer's check (above) brings it there.
   */
  async matchServer(why: string) {
    for (let i = 0; i < 8 && this.busy; i++) await this.flush();
    const answer = await this.client.load(this.mode);
    if (answer.status !== 200 || !answer.body.save || this.busy) return;
    this.redrafts = (answer.body.redrafts as OpenRedrafts | undefined) ?? {};
    if (stableJson(answer.body.save) !== stableJson(this.save)) this.replace(answer.body.save as unknown as Save, answer.body.version, why);
    else this.version = this.held = answer.body.version;
  }

  /**
   * The server's save loaded again, the copy made it. Never with a call out (HOR-9155, `loading`): one asked meanwhile is
   * the one already out, it waits for the call out to be answered, and no call goes till it's here. `inCall`: asked by a
   * call's own refusal (send), which waits on it with nothing else out; what was asked behind it goes as before, the
   * moves made since dropped. Asked for a copy that differs, the moves made while it was out (pressed after the copy was
   * found differing, never sent) go on the server's save as the player made them, and a roll asked meanwhile is sent on
   * it: put over the copy, an Undo pressed then came undone with nothing sent.
   */
  reload(why: string, inCall = false): Promise<void> {
    // A call's own refusal with a load already out: that load waits for this very call, and brings the server's save
    // once it's done. Waited on here, each waited on the other and nothing went again.
    if (this.loading) return inCall ? Promise.resolve() : this.loading;
    const ahead = inCall ? null : this.sending;
    const load = async () => {
      if (ahead) await ahead.catch(() => undefined);
      const answer = await this.client.load(this.mode, false, this.run?.id);
      // Mid-run the server refuses to hand back the pre-run save: keep the copy as it stands, no trouble told.
      if (answer.status === 409 && answer.body.error === 'run_state_mismatch') return;
      if (answer.status !== 200) {
        const error = answer.body.error;
        if (answer.status === 503 && error !== 'full') return this.hooks.trouble('closed', answer.body.line, readNotice(answer.body, Date.now(), true));
        return this.hooks.trouble(answer.status === 426 ? 'build' : answer.status === 401 ? 'signedOut' : error === 'banned' ? 'banned' : error === 'full' ? 'full' : 'offline');
      }
      this.redrafts = (answer.body.redrafts as OpenRedrafts | undefined) ?? {};
      // Counted for the page's session (HOR-8849, pageSession.ts), which each act's header carries.
      noteSaveReloaded();
      this.replace(answer.body.save as unknown as Save, answer.body.version, why, !inCall);
    };
    const loading = load().finally(() => {
      this.loading = null;
      if (!inCall && (this.queue.length || this.waiting)) this.schedule(0);
    });
    this.loading = loading;
    return loading;
  }

  /**
   * The copy made `save`, in place (the game holds this object), the moves not sent dropped; or with `keep` (a run's end,
   * run.ts finished, HOR-7705) made again on it, each as the player made it, and sent: the moves made at Charsi's from
   * the death screen or in the camp while the run's end was on its way were made after the end was taken, so the
   * server's end never held them, and dropped they came undone (a rank bought, its gold back; an item sold back in the
   * bag). One that no longer applies to the server's save is dropped, as before.
   */
  replace(save: Save, version: number, why: string, keep = false) {
    // A newer build's save (HOR-7766): never taken as the copy, and online play stops here.
    if (newerSave(save)) return this.stopNewer();
    const moves = keep ? this.queue.map((body, i) => ({ body, env: this.queueEnvs[i] ?? {} })) : [];
    const copy = this.save as unknown as Record<string, unknown>;
    // What this page has seen stays seen (HOR-7969, seenAfter): the server's save never holds it.
    const theirs = save as unknown as Record<string, unknown>;
    const seen = [...SEEN_NOTES].map((key) => [key, seenAfter(key, copy[key], theirs[key])] as const);
    for (const key of Object.keys(copy)) if (!(key in save)) delete copy[key];
    Object.assign(copy, save);
    for (const [key, value] of seen) {
      if (value === undefined) delete copy[key];
      else copy[key] = value;
    }
    this.version = this.held = version;
    this.queue = [];
    this.queueEnvs = [];
    this.bases = [];
    this.unsure = null;
    this.waitingBase = this.batchedFor = null;
    this.batchTries = this.batchAgainAt = 0;
    this.ready = null;
    // Made again ahead of a roll waiting (HOR-9155: one asked while the save was loaded again), as they were made before
    // it: behind it, a move with no handler to run again was dropped.
    const waiting = this.waiting;
    this.waiting = null;
    try {
      for (const { body, env } of moves) this.act(body, env);
    } finally {
      this.waiting ??= waiting;
    }
    this.run?.replaced(save, version);
    syncWsRunSave(this.save);
    this.hooks.reset(why);
  }

  /** Online play stopped on a newer build's save (HOR-7766): what waited dropped, nothing sent again, the game told. */
  private stopNewer() {
    if (this.newer) return;
    this.newer = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.queue = [];
    this.queueEnvs = [];
    this.bases = [];
    this.unsure = null;
    this.waiting = this.waitingBase = null;
    this.behind = [];
    this.ready = null;
    this.hooks.trouble('build');
  }
}
