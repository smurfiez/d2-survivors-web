// A Hardcore hero's life record (HOR-3540, docs/design/2026-10-26-hardcore.md "3. The service: a life it saw", and
// docs/design/2026-10-27-life-record.md): the climb record (climb.ts) widened to every run. Battle.net believed its
// realm because the realm held the character; the service can't hold the save, but it sees each run begin and end, and
// ranks a hero only while it saw all of them. Pure, no game imports: the game keeps the record in the sealed save
// (src/game/hcLife.ts) and the service walks it (`walkLife`) and keeps what it saw of each hero (`Lives`).
//
// The record: where it starts (`base`, the last step the service confirmed: its fingerprint and how many steps her line
// had there), then each step since, each hashed onto the one before:
//  - `i`, a run's check-in: its ticket, the run's own random id, which the service takes as the run starts;
//  - `b`, an act begun in it: where (`hc-normal:2`, `hc-tier-40:1`), once a ticket, as each act's start writes the save;
//  - `e`, its end: a clear (`c`), an exit (`x`: SAVE AND EXIT, or a tab closed mid-run and checked out as the next run
//    starts) or a death (`d`).
// Past LIFE_STEPS the oldest fold into one stretch (`fold`: how many, and the last one's fingerprint), so a hero who
// plays offline for good keeps a record of a few KB. A confirmation trims what it covered (`confirmLife`).
//
// The service's rule (`walkLife`): she ranks while every ticket her record shows was one it took, in order, each
// checked out on it, no act begun twice on one ticket, and her record follows the line it holds. Her reasons, for good:
//  - `offline`: a run whose check-in never reached the service (no network, SEND MY RUNS off), or steps folded away
//    unseen;
//  - `restored`: a record that isn't the one the service holds (a save copied back), a check-in while a ticket of hers
//    is open and her record doesn't account for it, or an act begun twice on one ticket;
//  - `edited`: a fingerprint that doesn't follow, an act or an end with no run open (a death aside: START OVER's), or
//    the save's own mark (HOR-3539's seal: src/game/meta.ts Hero.unranked);
//  - `dead`: a hero the service holds dead, whose key gets no ticket, and whose runs after are kept apart.
import { ACT_XP, ACT_XP_TIERS } from './actXp.ts';
import type { Keyed } from './chains.ts';
import { gainLevels, xpForLevel, type LbClass } from './rules.ts';
import { sha256 } from './sha256.ts';

/** Steps kept one by one, the latest; older ones fold. A run sends 3 (a Terror tier) to about 17 (three difficulties). */
export const LIFE_STEPS = 96;
/** The fingerprints of her line the service keeps, the latest: a record sent late (its answer lost) still walks. */
export const LINE_KEPT = 48;
/** Why a hero doesn't rank, for good (climb.ts WHYS holds them too, for a run's `unverified`). */
export const LIFE_WHYS = ['offline', 'restored', 'edited', 'dead'] as const;
export type LifeWhy = (typeof LIFE_WHYS)[number];
/** An end: a clear, an exit, a death. */
export type LifeEnd = 'c' | 'x' | 'd';

const HEX = /^[0-9a-f]{16}$/;
/** A ticket: the run's own random id (16 bytes, base64url), as a run id. */
export const TICKET = /^[A-Za-z0-9_-]{22}$/;
/** Where an act began: a board key and the act (`hc-hell:4`, `hc-tier-12:3`, `hc-tier-30:cows`). */
export const WHERE = /^hc-(normal|nightmare|hell|tier-[1-9]\d{0,3}):([1-5]|cows)$/;
/** A date's most: year 2100. */
const MAX_DATE = 4_102_444_800;

export interface LifeBase {
  /** Its fingerprint. */
  h: string;
  /** Her line's steps through it. */
  n: number;
}

/** A step as it's made, before its fingerprint: a check-in (`i`), an act begun (`b`), an end (`e`); `a` its date. */
export type NewLifeStep = { k: 'i'; t: string; a: number } | { k: 'b'; w: string; a: number } | { k: 'e'; e: LifeEnd; a: number };
export type LifeStep = NewLifeStep & { h: string };

/** The steps before the kept ones: how many, and the last one's fingerprint, which the steps after follow. */
export interface LifeFold {
  n: number;
  h: string;
}

/** Her record as the save keeps it (src/game/life.ts adds her hero id). */
export interface Life {
  base: LifeBase;
  fold?: LifeFold;
  steps: LifeStep[];
}

/** Her record as it's sent: with her key (climb.ts heroKey), never her id. */
export interface LifeRecord extends Life {
  k: string;
}

const utf8 = new TextEncoder();
const hexOf = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const print = (prev: string, kind: string, values: (string | number)[]) => hexOf(sha256(utf8.encode(`d2s-life/1|${prev}|${kind}|${values.join(',')}`)).subarray(0, 8));

/** Where every hero's line starts: from her key alone, so the service knows a new hero's. */
export const genesisPrint = (key: string) => print('', 'life', [key]);
/** A step's fingerprint, onto the one before. */
export function stepPrint(prev: string, s: NewLifeStep) {
  if (s.k === 'i') return print(prev, 'in', [s.t, s.a]);
  if (s.k === 'b') return print(prev, 'act', [s.w, s.a]);
  return print(prev, 'end', [s.e, s.a]);
}

/** A new hero's record: her line's start. */
export const newLife = (key: string): Life => ({ base: { h: genesisPrint(key), n: 0 }, steps: [] });

/** The record's last fingerprint and its place on her line. */
export function lifeHead(life: Life): LifeBase {
  const n = life.base.n + (life.fold?.n ?? 0) + life.steps.length;
  return { h: life.steps.at(-1)?.h ?? life.fold?.h ?? life.base.h, n };
}

/** The ticket of the run her record has open (checked in, no end yet), or null. */
export function openTicket(life: Pick<Life, 'steps'>): string | null {
  for (let i = life.steps.length - 1; i >= 0; i--) {
    const s = life.steps[i];
    if (s.k === 'e') return null;
    if (s.k === 'i') return s.t;
  }
  return null;
}

/** A step onto the record: its fingerprint, and past LIFE_STEPS the oldest folded. */
export function addLifeStep(life: Life, step: NewLifeStep): LifeStep {
  const made = { ...step, h: stepPrint(lifeHead(life).h, step) } as LifeStep;
  life.steps.push(made);
  while (life.steps.length > LIFE_STEPS) {
    const oldest = life.steps.shift()!;
    life.fold = { n: (life.fold?.n ?? 0) + 1, h: oldest.h };
  }
  return made;
}

/**
 * The service confirmed her line through its `n`th step, its fingerprint `h`: what that covered goes, and the base is
 * there. False when there's nothing to trim, the place falls inside the fold (its fingerprint isn't kept), or the
 * fingerprint isn't the record's there (the service holds another line: nothing of hers is trimmed for it).
 */
export function confirmLife(life: Life, n: number, h: string): boolean {
  if (!Number.isInteger(n) || !HEX.test(h) || n <= life.base.n || n > lifeHead(life).n) return false;
  const folded = life.base.n + (life.fold?.n ?? 0);
  if (n < folded) return false;
  if (n === folded) {
    if (life.fold?.h !== h) return false;
    delete life.fold;
    life.base = { h, n };
    return true;
  }
  const at = n - folded - 1;
  if (life.steps[at].h !== h) return false;
  life.steps = life.steps.slice(at + 1);
  delete life.fold;
  life.base = { h, n };
  return true;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]) => Object.keys(o).every((k) => keys.includes(k));

function readStep(raw: unknown): LifeStep | null {
  if (!isRecord(raw) || typeof raw.h !== 'string' || !HEX.test(raw.h) || !isInt(raw.a, 0, MAX_DATE)) return null;
  const { k, h, a } = raw;
  if (k === 'i' && onlyKeys(raw, ['k', 't', 'a', 'h']) && typeof raw.t === 'string' && TICKET.test(raw.t)) return { k, t: raw.t, a, h };
  if (k === 'b' && onlyKeys(raw, ['k', 'w', 'a', 'h']) && typeof raw.w === 'string' && WHERE.test(raw.w)) return { k, w: raw.w, a, h };
  if (k === 'e' && onlyKeys(raw, ['k', 'e', 'a', 'h']) && (raw.e === 'c' || raw.e === 'x' || raw.e === 'd')) return { k, e: raw.e, a, h };
  return null;
}

/**
 * A life record's shape (a save's or a run's), or null for anything else: its base, fold and at most LIFE_STEPS steps,
 * each of the right kinds. `extra` names the other keys it may have. Its fingerprints are the walk's to check.
 */
export function readLifeShape(raw: unknown, extra: readonly string[] = []): Life | null {
  if (!isRecord(raw) || !onlyKeys(raw, ['base', 'fold', 'steps', ...extra])) return null;
  const base = raw.base;
  if (!isRecord(base) || !onlyKeys(base, ['h', 'n']) || typeof base.h !== 'string' || !HEX.test(base.h) || !isInt(base.n, 0, 1e9)) return null;
  let fold: LifeFold | undefined;
  if (raw.fold !== undefined) {
    const f = raw.fold;
    if (!isRecord(f) || !onlyKeys(f, ['n', 'h']) || !isInt(f.n, 1, 1e9) || typeof f.h !== 'string' || !HEX.test(f.h)) return null;
    fold = { n: f.n, h: f.h };
  }
  if (!Array.isArray(raw.steps) || raw.steps.length > LIFE_STEPS) return null;
  const steps: LifeStep[] = [];
  for (const s of raw.steps) {
    const step = readStep(s);
    if (!step) return null;
    steps.push(step);
  }
  return { base: { h: base.h, n: base.n }, ...(fold && { fold }), steps };
}

/** A life record as sent: the shape, and her key. */
export function readLifeRecord(raw: unknown): LifeRecord | null {
  const life = readLifeShape(raw, ['k']);
  if (!life || !isRecord(raw) || typeof raw.k !== 'string' || !HEX.test(raw.k)) return null;
  return { k: raw.k, ...life };
}

/** Whether every fingerprint of the kept steps follows from the one before, as the game made them. */
export function lifePrintsHold(life: Life) {
  let prev = life.fold?.h ?? life.base.h;
  for (const s of life.steps) {
    if (s.h !== stepPrint(prev, s)) return false;
    prev = s.h;
  }
  return true;
}

// ---- The service's side ----

/** Where a dead hero fell (fallen.ts FallenHero's, as the ladder shows it). */
export interface LifeDeath {
  difficulty: 'normal' | 'nightmare' | 'hell';
  tier?: number;
  act: number;
  side?: 'cows' | 'tristram';
  /** When (seconds since 1970). */
  at: number;
  /** What killed her: the monster's name and its skill, as the game keeps them; none for Hardcore's START OVER. */
  by?: string;
  skill?: string;
  /** Buried living by Hardcore's START OVER. */
  end?: 'startOver';
}

/**
 * A run open at the end of her line: its ticket, the acts the game said it began as they began (`live`, each `where#h`:
 * where, and its step's fingerprint on her record), those her record showed (`walked`), when it checked in (seconds),
 * and whether the service took its check-in (`seen`).
 */
export interface OpenRun {
  t: string;
  live: string[];
  walked: string[];
  at: number;
  seen: boolean;
}

/** A live act as OpenRun.live keeps it. */
export const LIVE = /^hc-(normal|nightmare|hell|tier-[1-9]\d{0,3}):([1-5]|cows)#[0-9a-f]{16}$/;

/** What the service holds of a Hardcore hero, under her key. */
export interface LifeState {
  /** Her player's public id, her class, her name as her last call had it. */
  player: string;
  cls: LbClass;
  name: string | null;
  /** The latest fingerprints of her line (at most LINE_KEPT), the last at step `n`. */
  line: string[];
  n: number;
  /** The run open at the end of her line (checked in, not yet out). */
  open: OpenRun | null;
  /** Tickets taken. */
  tickets: number;
  /** Why she doesn't rank, for good; null while she does. */
  why: LifeWhy | null;
  /** Where she fell, once she's dead. */
  dead?: LifeDeath;
  /** The ladder's: her level and experience, and her deepest Terror tier on Hardcore's boards. */
  level: number;
  xp: number;
  deep: number;
  /** The furthest the acts the service saw her play could take her (HOR-3706, creditActs): the ladder's ceiling. */
  top: { level: number; xp: number };
  /** Her furthest verified clear's place (placeRank), -1 before any: an act further than one past it counts as one past it. */
  reach: number;
  /** Her ladder numbers are past `top`: shown as they are, marked as possibly odd, never held back or unranked. */
  odd?: true;
  /** When the service last heard of her (seconds). */
  seen: number;
  /** Her latest clear the service stored (its run id, GET /runs/<id>): her character screen from the ladder (HOR-3541). */
  run?: string;
}

/** What a walk found. */
export interface LifeWalk {
  /** Her reasons, this walk's (none: nothing wrong). */
  why: Set<LifeWhy>;
  /** The state as it stands after (a new object; the caller keeps it). */
  state: LifeState;
  /** The runs it saw checked out, each with its end. */
  closed: { t: string; e: LifeEnd }[];
  /** The confirmation the answer carries: her line's place and fingerprint there, which trims her record. */
  head: LifeBase;
}

/** A new hero's state: her line's start. */
export const newState = (key: string, player: string, cls: LbClass, now: number): LifeState => ({ player, cls, name: null, line: [genesisPrint(key)], n: 0, open: null, tickets: 0, why: null, level: 1, xp: 0, deep: 0, top: { level: 1, xp: 0 }, reach: -1, seen: now });

/**
 * The first reason, for good: a hero's once set stays. A ranked hero's death is hers (`dead`, and on the ladder in red);
 * one unranked before keeps why.
 */
export function worstWhy(held: LifeWhy | null, found: Iterable<LifeWhy>): LifeWhy | null {
  if (held) return held;
  const set = new Set(found);
  return LIFE_WHYS.find((w) => set.has(w)) ?? null;
}

const copyOpen = (open: OpenRun | null): OpenRun | null => open && { ...open, live: [...open.live], walked: [...open.walked] };

/** The places a record holds a fingerprint at: its base, its fold's end and each step. */
function placesOf(record: Life): LifeBase[] {
  const out: LifeBase[] = [{ ...record.base }];
  let n = record.base.n;
  if (record.fold) {
    n += record.fold.n;
    out.push({ h: record.fold.h, n });
  }
  for (const s of record.steps) out.push({ h: s.h, n: ++n });
  return out;
}

/**
 * The service's walk of `record` for the hero under its key, from `held` (null: a hero it hasn't seen). `ticket`: a
 * check-in's own, whose step ends the record and which it takes now.
 *
 * Where the record meets her line (the latest place both hold a fingerprint at) its fingerprint must be the line's. A
 * record that doesn't meet it, or differs there, isn't the line the service walked: `restored` (a hero it holds: a save
 * copied back), or `offline` (one it doesn't: her runs went unseen). A fingerprint that doesn't follow from the one
 * before is `edited`. A fold past the line hides steps the service never walked: `offline`. Each step past the line is
 * then walked:
 *  - a check-in: its ticket the one taken now (only as the check-in itself), else that run went unseen (`offline`), but
 *    not one dated while the service itself was down (`down`, HOR-3906: a deploy's restart, a clean-up); one
 *    while a run the service took is open and not checked out on the record comes from a save from before its end
 *    (`restored`);
 *  - an act begun: twice on one ticket comes from a save copied back (`restored`);
 *  - an end: a clear, an exit or a death closes the run open. A death outside any run is Hardcore's START OVER burying
 *    her in the camp.
 * A record behind the line (sent again, its answer lost) changes nothing. A hero whose record isn't her line has the
 * record's own taken as hers from then on, so what comes next walks.
 */
export function walkLife(key: string, held: LifeState | null, record: Life, opts: { player: string; cls: LbClass; now: number; ticket?: string; down?: (at: number) => boolean }): LifeWalk {
  const why = new Set<LifeWhy>();
  const state: LifeState = held ? { ...held, line: [...held.line], open: copyOpen(held.open) } : newState(key, opts.player, opts.cls, opts.now);
  state.seen = opts.now;
  const closed: LifeWalk['closed'] = [];
  const head = lifeHead(record);
  if (!lifePrintsHold(record)) why.add('edited');
  const first = state.n - state.line.length + 1;
  const printAt = (n: number) => (n >= first && n <= state.n ? state.line[n - first] : null);
  const meet = placesOf(record)
    .filter((p) => p.n >= first && p.n <= state.n)
    .at(-1);
  // A record that ends before the line kept (LINE_KEPT) begins, sent with no ticket: a clear the game held in its queue
  // (its checkpoints first, a back-off) while her later calls walked on (HOR-6238). Nothing in it is new, and nothing of
  // it can be held to the line, so it changes nothing, as a record behind the line does. A check-in that far behind is
  // still a save copied back: hers always ends in its own new step.
  if (!meet && held && !opts.ticket && head.n < first) {
    state.why = worstWhy(state.why, why);
    return { why, state, closed, head };
  }
  if (!meet || printAt(meet.n) !== meet.h) {
    why.add(held ? 'restored' : 'offline');
    // Not her line: the record's own is hers from now on, so her next walks follow it.
    state.line = [head.h];
    state.n = head.n;
    state.open = opts.ticket ? { t: opts.ticket, live: [], walked: [], at: opts.now, seen: true } : null;
    if (opts.ticket) state.tickets++;
    state.why = worstWhy(state.why, why);
    return { why, state, closed, head };
  }
  if (head.n <= state.n) {
    // On the line or behind it: walked before, nothing new.
    state.why = worstWhy(state.why, why);
    return { why, state, closed, head };
  }
  // The steps past the line. Where the line ends inside the fold, steps were folded unseen: the run open there unknown.
  const foldEnd = record.base.n + (record.fold?.n ?? 0);
  const blind = foldEnd > state.n;
  if (blind) why.add('offline');
  let run = blind ? null : copyOpen(state.open);
  // A seen run's acts count toward the ladder's ceiling as it closes (creditActs).
  const close = (open: OpenRun) => {
    if (open.seen) creditActs(state, open, opts.now);
  };
  const last = record.steps.at(-1);
  let pos = foldEnd;
  const added: string[] = blind ? [record.fold!.h] : [];
  for (const step of record.steps) {
    pos++;
    if (pos <= state.n) continue;
    added.push(step.h);
    if (step.k === 'i') {
      if (run?.seen) why.add('restored');
      if (run) {
        closed.push({ t: run.t, e: 'x' });
        close(run);
      }
      const own = !!opts.ticket && step === last && step.t === opts.ticket;
      // Unseen, unless the service itself was down as it began (HOR-3906).
      if (!own && !opts.down?.(step.a)) why.add('offline');
      else state.tickets++;
      run = { t: step.t, live: [], walked: [], at: opts.now, seen: own };
    } else if (step.k === 'b') {
      if (!run) {
        if (!blind) why.add('edited');
      } else if (run.walked.includes(step.w)) why.add('restored');
      else run.walked.push(step.w);
    } else {
      if (run) {
        closed.push({ t: run.t, e: step.e });
        close(run);
      }
      // An end with no run open: a death outside one is START OVER's burial in the camp; anything else wasn't made.
      else if (step.e !== 'd' && !blind) why.add('edited');
      if (step.e === 'd') why.add('dead');
      run = null;
    }
  }
  state.line = [...(blind ? [] : state.line), ...added].slice(-LINE_KEPT);
  state.n = head.n;
  state.open = run;
  state.why = worstWhy(state.why, why);
  return { why, state, closed, head };
}

/**
 * An act begun, as the game says it the moment it begins (POST /hc/act): on the run the service has open under that
 * ticket, with its step's fingerprint `h`. The same act and step again is the call sent twice (its answer lost): nothing
 * new. The same act with another step comes from a save copied back to before it began (`restored`). Null when the
 * ticket isn't the open one the service took (the run checked out, or never taken): nothing to hold it to.
 */
export function actBegun(held: LifeState, ticket: string, where: string, h: string, now: number): { state: LifeState; why: LifeWhy | null } | null {
  if (!held.open || held.open.t !== ticket || !held.open.seen) return null;
  const open = copyOpen(held.open)!;
  const entry = `${where}#${h}`;
  if (open.live.includes(entry)) return { state: { ...held, open, seen: now }, why: null };
  const twice = open.live.some((l) => l.slice(0, l.indexOf('#')) === where);
  if (!twice && open.live.length < 64) open.live.push(entry);
  const state: LifeState = { ...held, open, seen: now, ...(twice && { why: worstWhy(held.why, ['restored']) }) };
  return { state, why: twice ? 'restored' : null };
}

/**
 * The ladder's ceiling (HOR-3706): the furthest a hero's played acts could take her. Each act the service saw her play
 * gives at most what the most of any act there gave in the balance harness's careers and climbs (actXp.ts, measured on
 * the game as it is, tools/harness/xp-ceiling.ts), times ACT_XP_MARGIN, gained as the game gains it (rules.ts
 * gainLevels: ExpRatio past 70 cuts it as it cuts hers). Where she plays counts only as far as her verified clears
 * reach: one place past her furthest (Nightmare after a verified Normal clear, a tier one past her deepest), so a call
 * naming a deeper place earns no more. And an act counts only once its run has lasted ACT_MIN for it on the service's
 * clock. A ladder level past the ceiling stays on the ladder as she said it, marked as possibly odd.
 */
export const ACT_MIN = 60;
export const ACT_XP_MARGIN = 2;
const DIFFICULTY_RANK: Readonly<Record<string, number>> = { normal: 0, nightmare: 1, hell: 2 };

/** A place's rank: Normal 0, Nightmare 1, Hell 2, Terror tier N 2 + N; null for one that isn't. */
export function placeRank(where: string): number | null {
  const m = /^(?:hc-)?(normal|nightmare|hell|tier-(\d+))[:]/.exec(where);
  if (!m) return null;
  return m[2] ? 2 + Number(m[2]) : DIFFICULTY_RANK[m[1]];
}

/** A clear's board's rank (placeRank's). */
export const boardRank = (board: { kind: 'difficulty'; difficulty: string } | { kind: 'tier'; tier: number }) => (board.kind === 'tier' ? 2 + board.tier : DIFFICULTY_RANK[board.difficulty]);

/** The most one act gives at a place of `rank`, its act `act` ('1'-'5' or 'cows'), before ACT_XP_MARGIN. */
export function actXp(rank: number, act: string): number {
  const hell = Math.max(0, ...Object.entries(ACT_XP).filter(([k]) => k.startsWith('hell:')).map(([, v]) => v));
  if (rank <= 2) {
    const difficulty = ['normal', 'nightmare', 'hell'][Math.max(0, rank)];
    const acts = Object.entries(ACT_XP).filter(([k]) => k.startsWith(`${difficulty}:`));
    return ACT_XP[`${difficulty}:${act}`] ?? Math.max(0, ...acts.map(([, v]) => v));
  }
  // A tier: the most of any measured tier at or below it, never less than Hell's acts.
  let best = hell;
  for (const [tier, xp] of ACT_XP_TIERS) if (tier <= rank - 2) best = Math.max(best, xp);
  return best;
}

/** Credits a closed run's acts to her ceiling (`top`): each one, as many as ACT_MIN fits in the run's time since its check-in. */
export function creditActs(state: LifeState, run: OpenRun, now: number) {
  const wheres = [...new Set([...run.live.map((l) => l.slice(0, l.indexOf('#'))), ...run.walked])];
  const count = Math.min(wheres.length, Math.floor(Math.max(0, now - run.at) / ACT_MIN));
  for (const where of wheres.slice(0, count)) {
    const rank = placeRank(where);
    if (rank === null) continue;
    const act = where.slice(where.indexOf(':') + 1);
    const raw = actXp(Math.min(rank, state.reach + 1), act) * ACT_XP_MARGIN;
    state.top = gainLevels(state.top.level, state.top.xp, raw);
  }
}

/**
 * The ladder's numbers after a call claiming `claim`: the higher of what it held and the claim (`exact`: the claim as
 * it is, a death's), its experience at most her level's need; and whether they're past her ceiling (`odd`).
 */
export function ladderNumbers(held: Pick<LifeState, 'level' | 'xp' | 'top'>, claim: { level: number; xp: number }, exact = false) {
  const said = { level: claim.level, xp: Math.min(claim.xp, xpForLevel(claim.level)) };
  const higher = exact || said.level > held.level || (said.level === held.level && said.xp > held.xp);
  const { level, xp } = higher ? said : held;
  const odd = level > held.top.level || (level === held.top.level && xp > held.top.xp + 1e-6);
  return { level, xp, odd };
}

/** The ladder's order (D2's Battle.net ladder, by experience): level, experience, then her deepest tier. */
export const ladderOrder = (a: Pick<LifeState, 'level' | 'xp' | 'deep'>, b: Pick<LifeState, 'level' | 'xp' | 'deep'>) => b.level - a.level || b.xp - a.xp || b.deep - a.deep;

/** Every Hardcore hero the service has seen, under her key: the store keeps them (server/leaderboardStore.ts). */
export class Lives {
  private heroes: Keyed<LifeState>;

  /** In memory, or where the service's database keeps them (HOR-4117, chains.ts Keyed). */
  constructor(heroes: Keyed<LifeState> = new Map()) {
    this.heroes = heroes;
  }

  get size() {
    return this.heroes.size;
  }

  get(key: string) {
    return this.heroes.get(key) ?? null;
  }

  set(key: string, state: LifeState) {
    this.heroes.set(key, state);
  }

  entries() {
    return [...this.heroes.entries()];
  }

  /** The players' heroes go (a removal on request). */
  forget(players: Set<string>) {
    for (const [key, s] of [...this.heroes.entries()]) if (players.has(s.player)) this.heroes.delete(key);
  }

  clear() {
    this.heroes.clear();
  }
}
