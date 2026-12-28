// A hero's climb record (HOR-3060, docs/design/2026-10-25-verified-climbs.md): every Terror tier she has cleared since
// the last run the leaderboard service confirmed, each with its tier, her world clock, its time and its date, and a
// fingerprint linking it to the one before (a hash chain). The game keeps it in the save (src/game/climb.ts) and sends
// it with every run, so a run lost offline, held by SEND MY RUNS off or dropped by the queue leaves no hole; the service
// walks it (`walk`) from the head it keeps for the hero (chains.ts) and counts tier N on the main board only if the chain
// holds N-1. Pure, no game imports: the service has no D2 files.
//
// What it holds:
//  - `base`: where it starts, the last clear the service confirmed (its fingerprint, the tier her chain reached there,
//    that clear's clock and date, and how many clears she has made since her record began, `n`); or a claim, a start
//    the service hasn't seen: a new hero's (tier 0), a hero from before the chain (her own climb's tier), or a record
//    started again (damaged, or behind what an older build cleared). The service caps a claim at what it holds for her.
//  - `steps`: the latest CLIMB_STEPS clears one by one;
//  - `fold`: every clear before them in one stretch: the tier her chain must hold before it (`r`) and the one it reaches
//    (`u`), how many, the clocks and dates at its two ends and its seconds. 9,999 tiers with sending off stay one fold and
//    fifty steps, about 4 KB.
// Folding rewrites the fingerprints after it, and a confirmation trims what it covered (`confirm`); neither touches a
// clear the service hasn't seen. Numbers are whole: clocks and times in seconds, dates in seconds since 1970.
//
// A death in a tier goes on it too (a step marked `x`, the owner's of 25 Oct: catch save scumming), and is sent to the
// service at once (server/leaderboard.ts POST /deaths): a save exported before a tier run and imported after its death
// undoes the death's cost (terror.ts tierLost), and only the service can tell. A death never raises the tier the chain
// holds; the service counts each hero's (chains.ts), and a run whose chain lacks one it holds is `restored`.
import { clearReach, MAX_TIER, timeFloor } from './rules.ts';
import { sha256 } from './sha256.ts';

/** Clears kept one by one, the latest; older ones fold into one stretch. */
export const CLIMB_STEPS = 50;
/** The most steps a record (or a save) may hold: CLIMB_STEPS, with room. */
export const MAX_STEPS = 64;
/** A tier's shortest time (rules.ts timeFloor: its waves', HOR-3067), less a margin for rounding. */
export const TIER_SECONDS = Math.floor(timeFloor(true) * 0.95);
/**
 * A clear's clock is past the one before it by its tier's time, and its date by at least as much (the game's clock never
 * runs ahead of the wall's: a slow frame loses time, it never gains it). Held to this share of it, for rounding.
 */
export const CLOCK_SHARE = 0.9;
/**
 * The dates' leeway: a device's clock set a little back between two clears (a time sync moves it seconds). A date
 * further back than this is the device's clock set back (a clock days ahead put right, the owner's of 25 Oct: every
 * valid run counts), and that clear's time since the one before can't be told from the dates: its world clock still
 * is (`clock`).
 */
export const SKEW = 60;
/**
 * The most a clear's date may fall short of its floor (the last date and its tier's time) as a clock put right (s,
 * HOR-6013): a device's clock a few minutes fast that resyncs mid-session (NTP) lands its next clear's date within
 * a tier's time of the last, not before it. It walks while its world clock grew as it should (`clock`, the save's
 * clock, which the dates never replace), and the dates go on from it. A correction past it lands before the last date,
 * forgiven already as set back past SKEW.
 */
export const CORRECTION = 15 * 60;
/** A world clock's most: resume.ts MAX_RUN_TIME, an hour for each tier. */
const MAX_CLOCK = MAX_TIER * 3600;
/** A date's most: year 2100. */
const MAX_DATE = 4_102_444_800;

/**
 * Why a run doesn't count on the main board (it shows on the board's unverified list instead, never dropped):
 *  - `restored`: her chain lacks a death in a tier the service already holds: the save was restored from before it;
 *  - `chain`: a run from this build with no climb record, or whose last clear isn't the run's own tier;
 *  - `gap`: her chain doesn't hold the tier below the run's;
 *  - `hash`: a fingerprint that doesn't follow from the one before (a record changed by hand);
 *  - `clock`: her world clock went back, or grew less than the tiers take;
 *  - `date`: the clears' dates came faster than play (a date set back is the device's clock put right, never this);
 *  - `band`: her pace or damage far past her class's on the tiers around it (chains.ts);
 *  - `items`: an item from a deeper tier than the save's heroes have reached, or made after the run (chains.ts itemsFit);
 * and a Hardcore hero's, for good (HOR-3540, life.ts LIFE_WHYS), whose every run then stays off the board: `offline` (a
 * run the service never saw begin), `edited` (her save's seal broken, or her life record changed), `dead` (a hero it
 * holds dead), and `restored` (her save copied back), which a Softcore tier run shares;
 * and `unseen` (HOR-5971, checks.ts covered): too few of the tier's checkpoints reached the service, Softcore's or
 * Hardcore's; and `chase` (HOR-6135, chase.ts): a Hellfire Torch or Annihilus worn whose find the service never saw, or
 * a key, organ or Stone of Jordan spent that it never saw found. Appended, never
 * renumbered: the store keeps each as its bit (chains.ts whyBits).
 */
export const WHYS = ['chain', 'gap', 'hash', 'clock', 'date', 'band', 'items', 'restored', 'offline', 'edited', 'dead', 'unseen', 'chase'] as const;
export type Why = (typeof WHYS)[number];

/** Where a record starts: the last clear the service confirmed, or a claim it hasn't seen. */
export interface ClimbBase {
  /** Its fingerprint. */
  h: string;
  /** The tier her chain reached there: the service's, or the claim's. */
  t: number;
  /** Her world clock there (seconds); a claim's is 0. */
  c: number;
  /** Its date (seconds since 1970); a claim's is 0. */
  a: number;
  /** How many clears her record has made before it, for trimming on a confirmation. */
  n: number;
}

/** One clear, or a death in a tier (`x`). */
export interface ClimbStep {
  /** The tier. */
  t: number;
  /** Her world clock as its boss fell, or as she fell (seconds). */
  c: number;
  /** The tier run's time (seconds). */
  s: number;
  /** Its date (seconds since 1970). */
  a: number;
  /** A death: the tier was lost, not cleared. */
  x?: 1;
  /** A replay's clear (HOR-1333): outside the climb, it never opens tiers past it (HOR-2134, stepReach). */
  p?: 1;
  h: string;
}

/** Every clear older than the steps, in one stretch. */
export interface ClimbFold {
  /** The tier her chain must hold before it: its clears each came within one of what she held or had cleared in it. */
  r: number;
  /** The highest tier in it. */
  u: number;
  /** Its clears and deaths. */
  n: number;
  /** Its deaths, among them; none: 0. */
  k?: number;
  /** The clocks at its first and last clear. */
  c: number;
  d: number;
  /** Its tiers' seconds. */
  s: number;
  /**
   * The dates: `b` its last clear's, `a` its first clear's less each time the device's clock went back in it (SKEW), so
   * `b - a` is the time its clears took by the device's clock.
   */
  a: number;
  b: number;
  /** Its clears whose date went back past SKEW (the device's clock set back): their time since the one before can't be told; none: 0. */
  j?: number;
  h: string;
}

/** A hero's record: her id (random, permanent, made with her record) and her clears since the base. */
export interface Climb {
  hero: string;
  base: ClimbBase;
  fold?: ClimbFold;
  steps: ClimbStep[];
}

/** The record as a run carries it (record.ts RunRecord.climb): with what the item checks read of the save. */
export interface ClimbRecord extends Climb {
  /**
   * When the save was made (seconds since 1970), if this build made it. Not checked (chains.ts itemsFit): 20261025.1
   * stamped existing saves as they loaded, so their items are older.
   */
  since?: number;
  /** The save's longest world clock, every hero's (seconds): an item made before HOR-3051 has its minute as its level. */
  top: number;
  /** The save's furthest Terror tier, every hero's, the fallen's too: an item's level is at most where it could drop (rules.ts priceLevelMost). */
  deep: number;
}

const HEX = /^[0-9a-f]{16}$/;
export const HERO_ID = /^[A-Za-z0-9_-]{22}$/;
const utf8 = new TextEncoder();

const hexOf = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** A fingerprint: the first 8 bytes of SHA-256 over the one before and this entry's numbers, hex. */
function fingerprint(prev: string, kind: string, values: number[]) {
  return hexOf(sha256(utf8.encode(`d2s-climb/1|${prev}|${kind}|${values.join(',')}`)).subarray(0, 8));
}

export const claimPrint = (hero: string, t: number) => fingerprint(hero, 'claim', [t]);
export const stepPrint = (prev: string, s: Pick<ClimbStep, 't' | 'c' | 's' | 'a' | 'x' | 'p'>) => fingerprint(prev, s.x ? 'death' : s.p ? 'replay' : 'step', [s.t, s.c, s.s, s.a]);

/**
 * The tier a step holds her chain to (HOR-2134): a clear's, with the tiers its time skipped (rules.ts clearReach); a
 * replay's its own tier; a death's none.
 */
export const stepReach = (s: Pick<ClimbStep, 't' | 's' | 'x' | 'p'>) => (s.x ? 0 : s.p ? s.t : clearReach(s.t, s.s));
export const foldPrint = (prev: string, f: Omit<ClimbFold, 'h'>) => fingerprint(prev, 'fold', [f.r, f.u, f.n, f.c, f.d, f.s, f.a, f.b, f.k ?? 0, ...(f.j ? [f.j] : [])]);

/** A claim: a start at tier `t` the service hasn't seen, after `n` clears of her record. */
export const claim = (hero: string, t: number, n: number): ClimbBase => ({ h: claimPrint(hero, t), t, c: 0, a: 0, n });

/** The fingerprints after the base, made again from it (after a fold or a trim). */
export function rehash(climb: Climb) {
  let prev = climb.base.h;
  if (climb.fold) prev = climb.fold.h = foldPrint(prev, climb.fold);
  for (const step of climb.steps) prev = step.h = stepPrint(prev, step);
}

/** The record's last fingerprint: the head it makes. */
export const endPrint = (climb: Climb) => climb.steps.at(-1)?.h ?? climb.fold?.h ?? climb.base.h;

/** Its clears and deaths since the base: what a confirmation counts. */
export const clearsOf = (climb: Pick<Climb, 'fold' | 'steps'>) => (climb.fold?.n ?? 0) + climb.steps.length;

/** The highest tier the record holds: the base's or a clear's. */
export const reachOf = (climb: Climb) => Math.max(climb.base.t, climb.fold?.u ?? 0, ...climb.steps.map(stepReach));

/** The highest tier the record's own clears reach, its base left out: where a walk counting every one ends at least. */
export const clearsReach = (climb: Pick<Climb, 'fold' | 'steps'>) => Math.max(0, climb.fold?.u ?? 0, ...climb.steps.map(stepReach));

/**
 * `step` folded into the stretch before the steps (or the first of one). A death needs what a clear of its tier needs,
 * and raises nothing. A date set back past SKEW (the device's clock put right) moves the stretch's first date back as
 * far, so its dates still span the time its clears took, and counts in `j`.
 */
export function foldIn(fold: Omit<ClimbFold, 'h'> | undefined, step: ClimbStep): Omit<ClimbFold, 'h'> {
  const k = (fold?.k ?? 0) + (step.x ? 1 : 0);
  if (!fold) return { r: Math.max(0, step.t - 1), u: stepReach(step), n: 1, ...(k && { k }), c: step.c, d: step.c, s: step.s, a: step.a, b: step.a };
  // Set back past SKEW, or short of its floor within CORRECTION (HOR-6013): either way the device's clock put right.
  const short = fold.b + step.s * CLOCK_SHARE - SKEW - step.a;
  const back = step.a < fold.b - SKEW || (short > 0 && short <= CORRECTION);
  const j = (fold.j ?? 0) + (back ? 1 : 0);
  return {
    r: step.t > fold.u + 1 ? Math.max(fold.r, step.t - 1) : fold.r,
    u: Math.max(fold.u, stepReach(step)),
    n: fold.n + 1,
    ...(k && { k }),
    c: fold.c,
    d: Math.max(fold.d, step.c),
    s: fold.s + step.s,
    a: back ? Math.max(0, fold.a - Math.max(0, fold.b - step.a)) : fold.a,
    b: step.a,
    ...(j && { j }),
  };
}

/** A clear onto the record: its fingerprint, and past CLIMB_STEPS the oldest folded. */
export function addStep(climb: Climb, step: Omit<ClimbStep, 'h'>) {
  climb.steps.push({ ...step, h: '' });
  let folded: Omit<ClimbFold, 'h'> | undefined = climb.fold;
  while (climb.steps.length > CLIMB_STEPS) folded = foldIn(folded, climb.steps.shift()!);
  if (folded) climb.fold = { ...folded, h: '' };
  rehash(climb);
}

/**
 * The service confirmed her record through her `through`th clear, its head `h` at tier `t`: what it covered goes, and
 * the base is that head. False when there's nothing to trim (an older confirmation), or the clears it covered end
 * inside the fold (folded since it was sent): the base stays, and the service still holds it.
 */
export function confirm(climb: Climb, through: number, h: string, t: number): boolean {
  let k = through - climb.base.n;
  if (k <= 0 || k > clearsOf(climb) || !HEX.test(h) || !Number.isInteger(t) || t < 0 || t > MAX_TIER) return false;
  let last: { c: number; a: number } = climb.base;
  if (climb.fold) {
    if (k < climb.fold.n) return false;
    last = { c: climb.fold.d, a: climb.fold.b };
    k -= climb.fold.n;
    delete climb.fold;
  }
  if (k > 0) last = climb.steps[k - 1];
  climb.steps = climb.steps.slice(k);
  climb.base = { h, t, c: last.c, a: last.a, n: through };
  rehash(climb);
  return true;
}

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]) => Object.keys(o).every((k) => keys.includes(k));

function readBase(raw: unknown): ClimbBase | null {
  if (!isRecord(raw) || !onlyKeys(raw, ['h', 't', 'c', 'a', 'n'])) return null;
  const { h, t, c, a, n } = raw;
  if (typeof h !== 'string' || !HEX.test(h) || !isInt(t, 0, MAX_TIER) || !isInt(c, 0, MAX_CLOCK) || !isInt(a, 0, MAX_DATE) || !isInt(n, 0, 1e11)) return null;
  return { h, t, c, a, n };
}

function readStep(raw: unknown): ClimbStep | null {
  if (!isRecord(raw) || !onlyKeys(raw, ['t', 'c', 's', 'a', 'x', 'p', 'h'])) return null;
  const { t, c, s, a, x, p, h } = raw;
  if (!isInt(t, 1, MAX_TIER) || !isInt(c, 0, MAX_CLOCK) || !isInt(s, 0, 86_400) || !isInt(a, 0, MAX_DATE) || (x !== undefined && x !== 1) || typeof h !== 'string' || !HEX.test(h)) return null;
  // A replay's clear (HOR-2134): never a death.
  if (p !== undefined && (p !== 1 || x !== undefined)) return null;
  return { t, c, s, a, ...(x === 1 && { x }), ...(p === 1 && { p }), h };
}

function readFold(raw: unknown): ClimbFold | null {
  if (!isRecord(raw) || !onlyKeys(raw, ['r', 'u', 'n', 'k', 'c', 'd', 's', 'a', 'b', 'j', 'h'])) return null;
  const { r, u, n, k, c, d, s, a, b, j, h } = raw;
  if (!isInt(u, 0, MAX_TIER) || !isInt(r, 0, MAX_TIER) || !isInt(n, 1, 1e8) || !isInt(c, 0, MAX_CLOCK) || !isInt(d, 0, MAX_CLOCK) || !isInt(s, 0, 86_400 * 1e5)) return null;
  if ((k !== undefined && !isInt(k, 1, n)) || (j !== undefined && !isInt(j, 1, n)) || !isInt(a, 0, MAX_DATE) || !isInt(b, 0, MAX_DATE) || typeof h !== 'string' || !HEX.test(h)) return null;
  return { r, u, n, ...(k !== undefined && { k }), c, d, s, a, b, ...(j !== undefined && { j }), h };
}

/**
 * A climb record's shape (a save's, a code's or a run's), or null for anything else: its id, base, fold and at most
 * MAX_STEPS steps, each of the right kinds. `extra` names the other keys it may have. Its fingerprints are walk's (the
 * service's) and readSavedClimb's (the game's) to check.
 */
export function readClimbShape(raw: unknown, extra: readonly string[] = []): Climb | null {
  if (!isRecord(raw) || !onlyKeys(raw, ['hero', 'base', 'fold', 'steps', ...extra])) return null;
  if (typeof raw.hero !== 'string' || !HERO_ID.test(raw.hero)) return null;
  const base = readBase(raw.base);
  const fold = raw.fold === undefined ? undefined : readFold(raw.fold);
  if (!base || fold === null || !Array.isArray(raw.steps) || raw.steps.length > MAX_STEPS) return null;
  const steps: ClimbStep[] = [];
  for (const s of raw.steps) {
    const step = readStep(s);
    if (!step) return null;
    steps.push(step);
  }
  return { hero: raw.hero, base, ...(fold && { fold }), steps };
}

/** A run's record: the shape, and what the item checks read of the save. */
export function readClimbRecord(raw: unknown): ClimbRecord | null {
  const climb = readClimbShape(raw, ['since', 'top', 'deep']);
  if (!climb || !isRecord(raw)) return null;
  const { since, top, deep } = raw;
  if ((since !== undefined && !isInt(since, 0, MAX_DATE)) || !isInt(top, 0, MAX_CLOCK) || !isInt(deep, 0, MAX_TIER)) return null;
  return { ...climb, ...(since !== undefined && { since }), top, deep };
}

/** Whether every fingerprint follows from the one before, as the game made them. */
export function printsHold(climb: Climb) {
  let prev = climb.base.h;
  if (climb.fold) {
    if (climb.fold.h !== foldPrint(prev, climb.fold)) return false;
    prev = climb.fold.h;
  }
  for (const step of climb.steps) {
    if (step.h !== stepPrint(prev, step)) return false;
    prev = step.h;
  }
  return true;
}

/**
 * Where the service's walk stands: the tier the chain holds, the highest clock, the last clear's date (after a date set
 * back, the device's clock as it is now), the last fingerprint, and the deaths in tiers on its way (`dn`).
 */
export interface ChainState {
  reach: number;
  c: number;
  a: number;
  h: string;
  dn: number;
  /**
   * A claim's (chains.ts Chains.from): the latest date her records had shown. Its `dn` already holds every death she's
   * known to have, so a death of its record dated then or before is one of those and isn't counted again (HOR-6515).
   */
  seen?: number;
}

/**
 * A step as itself, apart from the fingerprints before it (HOR-6816): its fingerprint from nothing, so its tier, her
 * clock, its time, its date and its kind. A record folds its oldest clears past CLIMB_STEPS, which makes every
 * fingerprint after the fold anew, so two records of one hero holding the same clear, folded at different steps, give it
 * different fingerprints, while its mark is the same. Her clock and the date to the second set one clear apart from any
 * other, a save put back's among them.
 */
export const stepMark = (step: Pick<ClimbStep, 't' | 'c' | 's' | 'a' | 'x' | 'p'>) => stepPrint('', step);

/**
 * A fold as the stretch it covers (HOR-6816): the clocks and dates of its first and last clear, [c, d, a, b]. A clear
 * folded in a death's record has no mark of its own; a run's own clear whose clock and date both lie within such a
 * stretch is one of them (`passedBy`). A save put back plays on from an older clock, but after the death by the date.
 */
export type FoldSpan = [c: number, d: number, a: number, b: number];

/** What a death's walk keeps of the clears before it: their marks (`stepMark`) and its fold's stretch (`FoldSpan`). */
export interface Passed {
  marks: string[];
  folds: FoldSpan[];
}

/** Whether `step` is one `passed` names, or lies within a stretch it folded. */
export const passedBy = (passed: Passed, step: ClimbStep) =>
  passed.marks.includes(stepMark(step)) || passed.folds.some(([c, d, a, b]) => step.c >= c && step.c <= d && step.a >= a && step.a <= b);

/** What a walk found: where the chain ends, the fingerprints it passed, what went wrong, and the last clear's own problems. */
export interface Walk {
  end: ChainState;
  /** Every fingerprint after the start, in order: the chain's own. */
  prints: string[];
  /**
   * Every step's mark and the fold's stretch (`Passed`): what a death keeps of the clears before it, so a run made
   * before it and sent after it is told by its own clear, however its record or the death's folded (HOR-6816).
   */
  passed: Passed;
  /** Every problem on the way. */
  why: Set<Why>;
  /** The last clear's (or, with no steps, the fold's) problems; null with no clears at all. */
  last: Set<Why> | null;
}

/**
 * The service's walk (HOR-3060) over a record's fold and steps, from `from` (its head for the hero, or a claim capped
 * at what it holds for her). Each clear counts towards the tier the chain holds only
 * when nothing's wrong with it: within one of what she holds, a fast clear's skipped tiers held (`gap`; a fold's own `r`; stepReach), its fingerprint the one that
 * follows (`hash`), her clock grown by its time and its tier no shorter than a tier is (`clock`; the record's own clear
 * an Uber Tristram's, `own.finale`, has no waves to wait for, HOR-6643), its date no earlier
 * than that past the one before (`date`): the device's dates against each other, never the service's clock, so a
 * device's clock days off still walks (the owner, 25 Oct: a desktop's 5 days ahead was marked). A date further back than
 * SKEW is that clock put right: it walks, and the dates go on from it (HOR-3067's review: a corrected clock stalled the
 * climb). So is one short of its floor by CORRECTION at most while her clock rule holds (HOR-6013: a clock a few
 * minutes fast resynced mid-session landed between the two, and every later clear came out `gap+date`). One that fails holds the chain where it was; its clock and date still carry on. The fingerprints are the
 * service's own from `from`, so its end is its new head.
 */
export function walk(from: ChainState, climb: Pick<Climb, 'fold' | 'steps'>, own: { finale?: boolean } = {}): Walk {
  const at = { ...from };
  const why = new Set<Why>();
  const prints: string[] = [];
  const passed: Passed = { marks: [], folds: [] };
  let last: Set<Why> | null = null;
  const { fold } = climb;
  // A claim's deaths dated past what her records had shown are new; the ones before, its `dn` holds already. A fold's
  // aren't dated one by one: they're new only if the whole fold is.
  const newDeath = (a: number) => from.seen === undefined || a > from.seen;
  if (fold) {
    const wrong = new Set<Why>();
    const h = foldPrint(at.h, fold);
    const deaths = fold.k ?? 0;
    if (h !== fold.h) wrong.add('hash');
    if (at.reach < fold.r) wrong.add('gap');
    // A death's run may end at any second; only the clears are held to a tier's time. A clear after the device's clock
    // was set back (`j`) has no time by the dates.
    const gap = (fold.n - deaths - 1) * TIER_SECONDS * CLOCK_SHARE;
    const dated = Math.max(0, fold.n - deaths - 1 - (fold.j ?? 0)) * TIER_SECONDS * CLOCK_SHARE;
    if (fold.c < at.c || fold.d < fold.c + gap - 5 || fold.s < (fold.n - deaths) * TIER_SECONDS) wrong.add('clock');
    if (fold.b < fold.a || fold.b - fold.a < dated - SKEW) wrong.add('date');
    if (!wrong.size) at.reach = Math.max(at.reach, fold.u);
    at.c = Math.max(at.c, fold.d);
    at.a = fold.b;
    at.h = h;
    if (newDeath(fold.a)) at.dn += deaths;
    prints.push(h);
    passed.folds.push([fold.c, fold.d, fold.a, fold.b]);
    for (const w of wrong) why.add(w);
    last = wrong;
  }
  for (const [i, step] of climb.steps.entries()) {
    const wrong = new Set<Why>();
    const h = stepPrint(at.h, step);
    if (h !== step.h) wrong.add('hash');
    if (step.t > at.reach + 1) wrong.add('gap');
    // The record's own clear an Uber Tristram's (`own.finale`, HOR-6643): no waves, so no tier's time.
    const waves = !(own.finale && i === climb.steps.length - 1);
    if ((!step.x && waves && step.s < TIER_SECONDS) || step.c < at.c + step.s * CLOCK_SHARE - 5) wrong.add('clock');
    // Set back past SKEW: the device's clock put right, its time since the last clear unknown by the dates. Short of
    // its floor within CORRECTION, its world clock grown as it should (HOR-6013): a clock a few minutes fast resynced.
    const back = at.a > 0 && step.a < at.a - SKEW;
    const short = at.a + step.s * CLOCK_SHARE - SKEW - step.a;
    const corrected = short > 0 && short <= CORRECTION && !wrong.has('clock');
    if (at.a > 0 && !back && short > 0 && !corrected) wrong.add('date');
    // A death holds the chain where it is: only a clear raises it.
    // A clear raises it with the tiers its time skipped (HOR-2134, stepReach).
    if (!wrong.size && !step.x) at.reach = Math.max(at.reach, stepReach(step));
    at.c = Math.max(at.c, step.c);
    at.a = step.a;
    at.h = h;
    if (step.x && newDeath(step.a)) at.dn++;
    prints.push(h);
    passed.marks.push(stepMark(step));
    for (const w of wrong) why.add(w);
    last = wrong;
  }
  return { end: at, prints, passed, why, last };
}

/** The head a record makes from its base, its fingerprints the service's own (for a run it took before). */
export function endOf(climb: Climb) {
  let prev = climb.base.h;
  if (climb.fold) prev = foldPrint(prev, climb.fold);
  for (const step of climb.steps) prev = stepPrint(prev, step);
  return prev;
}

/** The hero's key the service keeps her chain under: never her id itself, as it never keeps a player's. */
export const heroKey = (hero: string) => hexOf(sha256(utf8.encode(`d2s-leaderboard-hero:${hero}`)).subarray(0, 8));

/** A new hero id: 16 random bytes, base64url (22 characters), as a player id. */
export function newHeroId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}
