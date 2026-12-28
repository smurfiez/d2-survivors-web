// AN OLD BUILD'S CLIENT, kept for the old leaderboard service's tests (HOR-7529): the game's hcLife.ts as builds
// before HOR-7493 ran it, with the calls that told the service each Hardcore run's start, acts, end and death. The
// game keeps only the save's half (src/game/hcLife.ts: the life record and its readers); this is how the builds still
// out there talk to the service until it retires (HOR-7092's release day), and goes with the service's tests then.
//
// Each Hardcore hero's life record in the save (HOR-3540, docs/design/2026-10-26-hardcore.md "3. The service: a life it
// saw", docs/design/2026-10-27-life-record.md), and the calls that tell the leaderboard service each run's start, its
// acts and its end (src/leaderboard/life.ts has the record's format and the service's walk). The service can't hold her
// save, but it sees every run of hers begin and end, and ranks her only while it saw all of them.
//
//  - Her hero id is made with her, at her first run (climb.ts heroIdFor), and her key (climb.ts heroKey) is what the
//    service knows her by. Her record (Save.lives) follows her id: a new hero's starts anew.
//  - A run's start checks in (`lifeCheckIn`): a run of hers still open on the record (a tab closed mid-run) is checked
//    out first, as an exit, then the new run's ticket goes on it, the save is written, and the check-in is sent. The run
//    never waits for its answer. The calls go out in turn (`inTurn`), so none of the run's overtakes its check-in on a
//    slow network.
//  - Each act's start (`lifeAct`) goes on the ticket once, as the act's start writes the save, and is sent at once with
//    its step's fingerprint, so a call sent twice is one act.
//  - Its end (`lifeEnd`): a clear rides with the run's record (leaderboard.ts makeRecord's `life`, queued as every run is,
//    to POST /hc/runs), an exit is sent as a check-out.
//  - A check-in, an act or a check-out waits in the save (Save.lifeCalls, HOR-4673) till the service answers it, oldest
//    first: one with no answer (lbRequest's 15 seconds, the service down or busy) is tried again on a back-off
//    (CALL_BACKOFF), as the browser comes back online and with each new call. Sent once and forgotten, a check-in lost
//    to a dropped connection left the hero unranked for good. A clear waiting in the runs' queue waits behind them
//    (leaderboardSend.ts holdHcRunsWhile), or the service would read her record past a check-in it never saw. A death (`lifeDied`, hardcoreDeath.ts, before the save's urgent write) moves her
//    record into the death's call, kept in the save (Save.lifeOut) and sent at once with fetch's keepalive, till the
//    service confirms it.
//  - Every answer that walked her record confirms a place on her line (`lifeConfirmed`), which trims it, and says why
//    she doesn't rank, once she doesn't (SavedLife.why), which the waypoint and the board's panel read.
//  - Graves come home: whenever the game reaches the service it asks after its living heroes by key (`askHeroes`); one
//    the service holds dead is laid among the fallen as the camp is next laid (`buryHome`).
//  - Offline: the waypoint asks the service as its panel opens when it hasn't answered for a few minutes
//    (REACH_STALE); a run started then is told once it answers. With SEND MY RUNS off nothing is kept to send, and a
//    start of a ranked hero takes a second click under `rankWarning`'s line. Her record still takes every run, sent or
//    not, so the service tells what it didn't see.
//
// The record's functions change the save and leave the write to the caller, as climb.ts's do; the calls' answers come
// back to the save the game holds then (installHcLife's host).
import { heroKey } from '../../src/leaderboard/climb.ts';
import { addLifeStep, confirmLife, LIFE_WHYS, lifePrintsHold, newLife, readLifeShape, type Life, type LifeBase, type LifeDeath, type LifeEnd, type LifeRecord, type LifeStep, type LifeWhy } from '../../src/leaderboard/life.ts';
import { HC_CALLS, validateAct, validateCheckIn, validateCheckOut, validateHcDeath, type HcCall, type HcDeathRecord } from '../../src/leaderboard/record.ts';
import type { DeadAnswer, HeroesResponse, LifeAnswer } from '../../src/leaderboard/api.ts';
import type { ClassName } from '../../src/game/classes/kit.ts';
import { CLASS_TREES } from '../../src/game/classes/trees.ts';
import { heroIdFor } from '../../src/game/climb.ts';
import { diagnostics } from '../../src/game/diagnostics.ts';
import type { FallenHero } from '../../src/game/fallen.ts';
import { newPlayerId } from '../../src/game/leaderboardId.ts';
import { sendHardcoreRuns } from './leaderboardSend.ts';
import type { Save } from '../../src/game/meta.ts';

/** A hero's life record as the save keeps it: the record, her hero id, the ticket of the run open and its acts, and why she doesn't rank. */
export type SavedLife = Life & {
  hero: string;
  /** The open run's ticket (its check-in may be trimmed already), and the acts begun on it. */
  ticket?: string;
  begun?: string[];
  /** Why she doesn't rank, for good, as the service last said. */
  why?: LifeWhy;
};

/** The deaths waiting for the service's word, at most: the oldest give way. */
export const LIFE_OUT = 12;

/**
 * A check-in, an act or a check-out waiting for the service's answer (HOR-4673, Save.lifeCalls): which, the call as
 * sent, and when it was made (ms).
 */
export interface LifeCallOut {
  p: 'checkin' | 'act' | 'checkout';
  c: Record<string, unknown>;
  at: number;
}
/** The calls waiting, at most (an act or a check-out gives way first: the next check-in carries its step), and for how many days. */
export const CALLS_MAX = 48;
export const CALLS_DAYS = 30;
/** The waits (s) after each try in a row that got no answer, the last kept from then on; longer if the service asks. */
export const CALL_BACKOFF = [10, 30, 60, 300, 900, 3600];
const CALL_PATH = { checkin: '/hc/checkin', act: '/hc/act', checkout: '/hc/checkout' } as const;
const CALL_CHECK = { checkin: validateCheckIn, act: validateAct, checkout: validateCheckOut } as const;
/** How long the service's last answer stands before the waypoint asks it again (ms): a few minutes. */
export const REACH_STALE = 3 * 60_000;

const CLASSES = Object.keys(CLASS_TREES) as ClassName[];
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const HERO_ID = /^[A-Za-z0-9_-]{22}$/;
const TICKET = /^[A-Za-z0-9_-]{22}$/;
const nowSeconds = (now: number) => Math.floor(now / 1000);

/** The records from a save, by class: each as this version writes it, its fingerprints holding; anything else dropped. */
export function readLives(raw: unknown): Save['lives'] {
  if (!isRecord(raw)) return undefined;
  const out: NonNullable<Save['lives']> = {};
  for (const cls of CLASSES) {
    const entry = raw[cls];
    if (!isRecord(entry) || typeof entry.hero !== 'string' || !HERO_ID.test(entry.hero)) continue;
    const life = readLifeShape(entry, ['hero', 'ticket', 'begun', 'why']);
    if (!life || !lifePrintsHold(life)) continue;
    const ticket = typeof entry.ticket === 'string' && TICKET.test(entry.ticket) ? entry.ticket : undefined;
    const begun = Array.isArray(entry.begun) ? entry.begun.filter((w): w is string => typeof w === 'string' && w.length <= 40).slice(0, 16) : undefined;
    const why = (LIFE_WHYS as readonly unknown[]).includes(entry.why) ? (entry.why as LifeWhy) : undefined;
    out[cls] = { ...life, hero: entry.hero, ...(ticket && { ticket }), ...(ticket && begun?.length && { begun }), ...(why && { why }) };
  }
  return Object.keys(out).length ? out : undefined;
}

/** The deaths waiting to be sent, from a save: each a call the service would take, the rest dropped. */
export function readLifeOut(raw: unknown): HcDeathRecord[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: HcDeathRecord[] = [];
  for (const entry of raw.slice(-LIFE_OUT)) {
    const call = validateHcDeath(entry);
    if (!('error' in call)) out.push(call);
  }
  return out.length ? out : undefined;
}

/** The calls waiting, from a save: each one the service would take, the rest dropped. */
export function readLifeCalls(raw: unknown): LifeCallOut[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: LifeCallOut[] = [];
  for (const entry of raw.slice(-CALLS_MAX)) {
    if (!isRecord(entry) || !Object.hasOwn(CALL_CHECK, entry.p as string) || !isRecord(entry.c) || typeof entry.at !== 'number' || !Number.isFinite(entry.at)) continue;
    const p = entry.p as LifeCallOut['p'];
    if (!('error' in CALL_CHECK[p](entry.c))) out.push({ p, c: entry.c, at: entry.at });
  }
  return out.length ? out : undefined;
}

/**
 * `cls`'s record as it stands for her hero now: made with her id from her first run (climb.ts heroIdFor), and anew for
 * a hero who isn't the one it was made for. The caller writes the save.
 */
export function lifeOf(save: Save, cls: ClassName, now = Date.now()): SavedLife {
  const hero = heroIdFor(save, cls, now);
  const held = save.lives?.[cls];
  if (held?.hero === hero) return held;
  const life: SavedLife = { ...newLife(heroKey(hero)), hero };
  save.lives = { ...save.lives, [cls]: life };
  return life;
}

/** Her record as a call sends it: under her key, never her id. */
export function lifeRecord(life: SavedLife): LifeRecord {
  return { k: heroKey(life.hero), base: { ...life.base }, ...(life.fold && { fold: { ...life.fold } }), steps: life.steps.map((s) => ({ ...s })) };
}

/** A run of hers checked in: the run open on her record (a tab closed mid-run) checked out first as an exit. */
export function lifeCheckIn(save: Save, cls: ClassName, now = Date.now()): { life: SavedLife; ticket: string } {
  const life = lifeOf(save, cls, now);
  if (life.ticket) lifeEnd(save, cls, 'x', now);
  const ticket = newPlayerId();
  addLifeStep(life, { k: 'i', t: ticket, a: nowSeconds(now) });
  life.ticket = ticket;
  delete life.begun;
  return { life, ticket };
}

/** An act begun on the run open (`where`: life.ts WHERE), once a ticket: its step, or null (no run open, or begun). */
export function lifeAct(save: Save, cls: ClassName, where: string, now = Date.now()): LifeStep | null {
  const life = save.lives?.[cls];
  if (!life?.ticket || life.begun?.includes(where)) return null;
  const step = addLifeStep(life, { k: 'b', w: where, a: nowSeconds(now) });
  life.begun = [...(life.begun ?? []), where];
  return step;
}

/** The run open ends: a clear, an exit or a death. False with none open (a death in the camp still goes on: `lifeDied`). */
export function lifeEnd(save: Save, cls: ClassName, end: LifeEnd, now = Date.now()): boolean {
  const life = save.lives?.[cls];
  if (!life?.ticket) return false;
  addLifeStep(life, { k: 'e', e: end, a: nowSeconds(now) });
  delete life.ticket;
  delete life.begun;
  return true;
}

/** What she sends as she stands: the call's common fields. */
export interface CallFacts {
  player: string;
  name: string | null;
  build: string;
  level: number;
  xp: number;
  /** The save's own mark on her (meta.ts Hero.unranked). */
  mark?: 'edited' | 'restored';
}

/** Her call's fields from her record and what she is now. */
export function lifeCall(life: SavedLife, cls: ClassName, facts: CallFacts): HcCall {
  if (cls === 'warlock') throw new Error('Not a legacy class');
  return {
    v: HC_CALLS,
    player: facts.player,
    name: facts.name,
    build: facts.build,
    class: cls,
    level: Math.max(1, Math.min(99, Math.floor(facts.level))),
    xp: Math.max(0, Math.round(facts.xp)),
    life: lifeRecord(life),
    ...(facts.mark && { mark: facts.mark }),
  };
}

/** Where she fell, as the service keeps it, from her record among the fallen. */
export const fellOf = (f: FallenHero): LifeDeath => ({
  difficulty: f.difficulty,
  ...(f.tier !== undefined && { tier: f.tier }),
  act: f.act,
  ...(f.side && { side: f.side }),
  at: f.at,
  ...(f.by && { by: f.by }),
  ...(f.skill && { skill: f.skill }),
  ...(f.end && { end: f.end }),
});

/**
 * A death (hardcoreDeath.ts, before the save's write): her record ends on it, a run open or not (START OVER buries her
 * in the camp), and moves into the death's call, kept in the save till the service confirms it (`send`: SEND MY RUNS
 * on); her record goes with her. The caller writes the save.
 */
export function lifeDied(save: Save, fallen: FallenHero, facts: CallFacts | null, now = Date.now()): HcDeathRecord | null {
  const cls = fallen.cls;
  const life = save.lives?.[cls];
  if (!life || (fallen.hero && life.hero !== fallen.hero)) return null;
  addLifeStep(life, { k: 'e', e: 'd', a: nowSeconds(now) });
  const { [cls]: _, ...rest } = save.lives!;
  if (Object.keys(rest).length) save.lives = rest;
  else delete save.lives;
  if (!facts) return null;
  const call: HcDeathRecord = { ...lifeCall(life, cls, { ...facts, level: fallen.level, xp: fallen.xp }), fell: fellOf(fallen) };
  save.lifeOut = [...(save.lifeOut ?? []), call].slice(-LIFE_OUT);
  return call;
}

/** The class whose living hero goes by `key`, or null. */
export function classOfKey(save: Save, key: string): ClassName | null {
  for (const cls of CLASSES) {
    const life = save.lives?.[cls];
    if (life && heroKey(life.hero) === key) return cls;
  }
  return null;
}

/**
 * The service confirmed her line to `head` and said why she doesn't rank, if she doesn't: her record trimmed, her
 * reason kept; a death waiting whose record ends there goes. `whole`: the answer is the service's word on her as it
 * holds her (a walk's), so no reason in it clears the one kept (HOR-3906: a mark the service took back, as for heroes it
 * marked for its own downtime). Whether anything changed (the caller writes).
 */
export function lifeConfirmed(save: Save, key: string, head: LifeBase | null, why: LifeWhy | null, whole = false): boolean {
  let changed = false;
  const waiting = save.lifeOut?.filter((d) => !(d.life.k === key && head && lifeEndsAt(d.life, head))) ?? [];
  if (save.lifeOut && waiting.length !== save.lifeOut.length) {
    changed = true;
    if (waiting.length) save.lifeOut = waiting;
    else delete save.lifeOut;
  }
  const cls = classOfKey(save, key);
  const life = cls ? save.lives![cls]! : null;
  if (!life) return changed;
  if (head && confirmLife(life, head.n, head.h)) changed = true;
  if (why && life.why !== why) {
    life.why = why;
    changed = true;
  } else if (!why && whole && life.why) {
    delete life.why;
    changed = true;
  }
  return changed;
}

/** Whether a record's last step is `head`. */
function lifeEndsAt(life: Life, head: LifeBase) {
  const n = life.base.n + (life.fold?.n ?? 0) + life.steps.length;
  return n === head.n && (life.steps.at(-1)?.h ?? life.fold?.h ?? life.base.h) === head.h;
}

/** The living heroes' keys, by class: those the service is asked after. */
export function livingKeys(save: Save): Map<string, ClassName> {
  const out = new Map<string, ClassName>();
  for (const cls of CLASSES) {
    const life = save.lives?.[cls];
    if (life) out.set(heroKey(life.hero), cls);
  }
  return out;
}

// ---- The calls ----

/** How a call goes out (leaderboardSend.ts lbRequest): its status and text, or null for both with no answer, and its Retry-After (s). */
export type HcRequest = (path: string, body: string, keepalive?: boolean) => Promise<{ status: number | null; body: string | null; retryAfter?: number | null }>;

/** What the calls need of the game: the save it holds now, its write, and what to do with the dead the service knows. */
export interface HcHost {
  save(): Save;
  write(urgent?: boolean): void;
  /** The service holds these living heroes dead: they're laid among the fallen when the game can (Game.ts buryHome). */
  dead(found: Map<ClassName, LifeDeath & { level: number; xp: number }>): void;
  /**
   * What a class's calls carry of the save (its player id, made if need be, her name, the build, the save's mark), or
   * null where nothing is sent: SEND MY RUNS off, an edited save, a build or page that sends nothing.
   */
  facts(save: Save, cls: ClassName): Omit<CallFacts, 'level' | 'xp'> | null;
  request: HcRequest;
  /** The calls waiting have all been answered: a clear held behind them may go (Game.ts: leaderboardSend.ts flushRuns). */
  drained?(): void;
}

let host: HcHost | null = null;
/** When the service last answered (ms), and whether the last ask got none. */
let answeredAt = 0;
let unreachable = false;
let asking: Promise<void> | null = null;
/**
 * The calls go one after another, each once the one before has its answer or gave up (lbRequest's 15 seconds): a
 * check-out or a death sent while its run's check-in is still on the way would reach the service first, which would
 * read the check-in on her record as a run it never saw begin (`offline`), a slow network unranking her for good.
 */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(call: () => Promise<T>): Promise<T> {
  const next = turn.then(call, call);
  turn = next.catch(() => {});
  return next;
}
/** The dead the service told of, by key: laid in the save as the camp is next laid. */
const deadKeys = new Map<string, LifeDeath & { level: number; xp: number }>();
/** The calls waiting going out (`sendLifeCalls`), whether one came meanwhile, the tries in a row with no answer, the next try's timer. */
let draining: Promise<void> | null = null;
let again = false;
let failures = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let listening = false;

/** What a class's death's call carries of the save (her level and experience are the fallen's), or null to send none. */
export function callFacts(save: Save, cls: ClassName): CallFacts | null {
  const facts = host?.facts(save, cls);
  return facts ? { ...facts, level: 1, xp: 0 } : null;
}

/** The game's own: the save, its write and the service (Game.ts, as the page opens). */
export function installHcLife(h: HcHost) {
  host = h;
  // Back online, what waits goes (HOR-4673).
  if (!listening && typeof addEventListener === 'function') {
    listening = true;
    addEventListener('online', () => void sendLifeCalls());
  }
  // As the game opens, what waits goes (HOR-6010): a reload dropped the retry timer, and the clear held behind the calls
  // waited for her next call or the browser's online event.
  if (lifeCallsWaiting(h.save())) void sendLifeCalls();
}

/** For tests: nothing installed, nothing heard. */
export function resetHcLife() {
  host = null;
  answeredAt = 0;
  unreachable = false;
  asking = null;
  turn = Promise.resolve();
  deadKeys.clear();
  draining = null;
  again = false;
  failures = 0;
  clearTimeout(retryTimer);
}

/** What the service last said of reaching it: `fresh` within REACH_STALE, `unreachable` after an ask that got no answer. */
export function reach(now = Date.now()): 'fresh' | 'stale' | 'unreachable' {
  if (unreachable) return 'unreachable';
  return now - answeredAt < REACH_STALE ? 'fresh' : 'stale';
}

function heard(status: number | null, now = Date.now()) {
  // No answer, or the service down: unreachable till the next answer.
  if (status === null || status >= 500) unreachable = true;
  else {
    unreachable = false;
    answeredAt = now;
  }
}

const parse = <T>(text: string | null): T | null => {
  try {
    return JSON.parse(text ?? 'null') as T | null;
  } catch {
    return null;
  }
};

/** Whether an answer means try again later: none came, the service busy or down (leaderboardSend.ts's rule). */
const retryable = (status: number | null) => status === null || status === 429 || status >= 500;

/**
 * A walk's answer (a check-in, a check-out, a death) onto `save`: its confirmation and why; a dead hero's answer to the
 * dead. Whether the save changed (the caller writes).
 */
function walkAnswer(save: Save, path: string, life: LifeRecord, answer: { status: number | null; body: string | null }): boolean {
  if (answer.status === 410) {
    const dead = parse<DeadAnswer>(answer.body);
    if (dead?.fell) told(save, life.k, dead.fell);
    // A death the service holds already: it's confirmed.
    return path === '/hc/deaths' && lifeConfirmed(save, life.k, endOf(life), null);
  }
  if (answer.status !== 200 && answer.status !== 201) {
    if (answer.status !== null) diagnostics.note('warn', `leaderboard: hardcore ${path} refused (${answer.status})`);
    return false;
  }
  const ok = parse<LifeAnswer>(answer.body);
  return !!ok?.life && lifeConfirmed(save, life.k, ok.life, ok.why ?? null, true);
}

/** A death's call (kept in Save.lifeOut till confirmed): its answer onto the save the game holds then. */
async function walkCall(path: string, call: HcCall, keepalive = false) {
  const h = host;
  if (!h) return;
  const body = JSON.stringify(call);
  const answer = await inTurn(() => h.request(path, body, keepalive));
  heard(answer.status);
  if (host && walkAnswer(host.save(), path, call.life, answer)) host.write();
}

const endOf = (life: Life): LifeBase => ({ n: life.base.n + (life.fold?.n ?? 0) + life.steps.length, h: life.steps.at(-1)?.h ?? life.fold?.h ?? life.base.h });

/** The service told of a dead hero: kept to lay her as the camp is next laid. */
function told(save: Save, key: string, fell: LifeDeath & { level: number; xp: number }) {
  deadKeys.set(key, fell);
  const cls = classOfKey(save, key);
  if (cls) host?.dead(new Map([[cls, fell]]));
}

/** A call kept in `save` to wait for its answer, past CALLS_MAX an act or a check-out giving way first, then the oldest. */
export function queueLifeCall(save: Save, p: LifeCallOut['p'], c: object, now = Date.now()) {
  const calls = [...(save.lifeCalls ?? []), { p, c: { ...c } as Record<string, unknown>, at: now }];
  while (calls.length > CALLS_MAX) {
    const i = calls.findIndex((q) => q.p !== 'checkin');
    calls.splice(Math.max(0, i), 1);
  }
  save.lifeCalls = calls;
}

/** Whether calls wait in `save` for the service's answer: a Hardcore clear waits behind them. */
export const lifeCallsWaiting = (save: Save) => !!save.lifeCalls?.length;

/** An answered call's answer onto `save`: a walk's as `walkAnswer`, an act's reason. Whether the save changed. */
function callAnswer(save: Save, q: LifeCallOut, answer: { status: number | null; body: string | null }): boolean {
  if (q.p !== 'act') return walkAnswer(save, CALL_PATH[q.p], q.c.life as LifeRecord, answer);
  const ok = answer.status === 201 ? parse<{ why?: LifeWhy }>(answer.body) : null;
  return !!ok?.why && lifeConfirmed(save, q.c.key as string, null, ok.why);
}

/**
 * The calls waiting in the save the game holds, oldest first, each once the one before was answered: an answer leaves
 * the save and goes onto it; at one that says try later the rest wait, tried again after the back-off. Past CALLS_DAYS
 * one is given up: the next call carries its step, and the service says what it missed.
 */
async function drain() {
  for (;;) {
    const h = host;
    if (!h) return;
    const save = h.save();
    const now = Date.now();
    const fresh = save.lifeCalls?.filter((q) => now - q.at < CALLS_DAYS * 86_400_000) ?? [];
    if (save.lifeCalls && fresh.length !== save.lifeCalls.length) {
      if (fresh.length) save.lifeCalls = fresh;
      else delete save.lifeCalls;
      h.write();
    }
    const q = fresh[0];
    if (!q) {
      failures = 0;
      clearTimeout(retryTimer);
      h.drained?.();
      return;
    }
    const body = JSON.stringify(q.c);
    const answer = await inTurn(() => h.request(CALL_PATH[q.p], body, q.p !== 'checkin'));
    heard(answer.status);
    if (retryable(answer.status)) {
      const wait = Math.max(CALL_BACKOFF[Math.min(failures, CALL_BACKOFF.length - 1)], answer.retryAfter ?? 0);
      failures++;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => void sendLifeCalls(), Math.min(24 * 3600, wait) * 1000);
      return;
    }
    failures = 0;
    if (!host) return;
    const held = host.save();
    const left = held.lifeCalls?.filter((c) => c !== q) ?? [];
    let changed = !!held.lifeCalls && left.length !== held.lifeCalls.length;
    if (changed) {
      if (left.length) held.lifeCalls = left;
      else delete held.lifeCalls;
    }
    if (callAnswer(held, q, answer)) changed = true;
    if (changed) host.write();
    // The save changed under it (another save held now): nothing more of this one's goes.
    if (held !== save) return;
  }
}

/** Sends the calls waiting (`drain`), once at a time: one queued meanwhile goes in the same pass. */
export function sendLifeCalls(): Promise<void> {
  if (draining) {
    again = true;
    return draining;
  }
  draining = (async () => {
    do {
      again = false;
      await drain();
    } while (again);
  })().finally(() => {
    draining = null;
  });
  return draining;
}

/** A call kept in the save the game holds, the save written, then sent with what waits before it. */
function keepAndSend(p: LifeCallOut['p'], c: object) {
  if (!host) return Promise.resolve();
  queueLifeCall(host.save(), p, c);
  host.write(true);
  return sendLifeCalls();
}

/** A run's check-in sent: the run never waits on it. */
export function sendCheckIn(call: HcCall & { ticket: string }) {
  return keepAndSend('checkin', call);
}

/** A run's exit sent (SAVE AND EXIT, a tier's time limit); the next check-in carries it too, if this doesn't arrive. */
export function sendCheckOut(call: HcCall) {
  return keepAndSend('checkout', call);
}

/** An act begun, sent at once on its ticket with its step's fingerprint. Only a reason comes back to the save. */
export function sendAct(save: Save, cls: ClassName, step: LifeStep) {
  const life = save.lives?.[cls];
  if (!life?.ticket || step.k !== 'b') return Promise.resolve();
  return keepAndSend('act', { v: HC_CALLS, key: heroKey(life.hero), ticket: life.ticket, where: step.w, h: step.h });
}

/**
 * The deaths waiting in the save, each sent with fetch's keepalive (a closing tab still sends it) till one is confirmed;
 * after the calls waiting, so her run's check-in reaches the service before her death, and after the Hardcore clears
 * waiting in the runs' queue, the back-off aside (HOR-6010, leaderboardSend.ts sendHardcoreRuns): a clear held by it
 * and sent after her death was stored `dead`, off her boards. The death waits on one answer at most.
 */
export async function sendDeaths(save: Save) {
  await sendLifeCalls();
  if (save.lifeOut?.length) await sendHardcoreRuns();
  await Promise.all((save.lifeOut ?? []).map((call) => walkCall('/hc/deaths', call, true)));
}

/**
 * Graves home: the save's living heroes asked after by key, and the calls and deaths waiting sent. Once at a time; the
 * dead the service holds go to the host.
 */
export function askHeroes(): Promise<void> {
  if (!host) return Promise.resolve();
  asking ??= (async () => {
    const save = host!.save();
    const keys = livingKeys(save);
    void sendDeaths(save);
    const h = host!;
    const body = JSON.stringify({ v: HC_CALLS, keys: [...keys.keys()] });
    const answer = await inTurn(() => h.request('/hc/heroes', body));
    heard(answer.status);
    const dead = answer.status === 200 ? parse<HeroesResponse>(answer.body)?.dead : null;
    const found = new Map<ClassName, LifeDeath & { level: number; xp: number }>();
    for (const [key, fell] of Object.entries(dead ?? {})) {
      deadKeys.set(key, fell);
      const cls = keys.get(key);
      if (cls) found.set(cls, fell);
    }
    if (found.size && host) host.dead(found);
  })().finally(() => {
    asking = null;
  });
  return asking;
}

/** The dead the service told of whose heroes still live in `save`, by class: the camp lays them among the fallen. */
export function deadHome(save: Save): Map<ClassName, LifeDeath & { level: number; xp: number }> {
  const out = new Map<ClassName, LifeDeath & { level: number; xp: number }>();
  for (const [key, cls] of livingKeys(save)) {
    const fell = deadKeys.get(key);
    if (fell) out.set(cls, fell);
  }
  return out;
}

/** The line before a ranked hero's start that isn't sent (SEND MY RUNS off). */
export const SENDING_OFF_LINE = (name: string) => `Send my runs is off. Played now, your ${name} won't be ranked again.`;

/**
 * Why a start of `cls`'s hero now would leave her unranked for good, or null: SEND MY RUNS off. None for a hero
 * unranked already, or a build or page that sends nothing anyway; nor while the service can't be reached, whose calls
 * wait till it can (HOR-4673).
 */
export function rankWarning(save: Save, cls: ClassName, name: string, opts: { sends: boolean; off: boolean }): string | null {
  if (save.mode !== 'hc' || !opts.sends) return null;
  if (save.lives?.[cls]?.why || save.heroes?.[cls]?.unranked) return null;
  return opts.off ? SENDING_OFF_LINE(name) : null;
}

/** Whether the waypoint should ask the service as its panel opens: it hasn't answered for REACH_STALE. */
export const askDue = (now = Date.now()) => reach(now) !== 'fresh';
