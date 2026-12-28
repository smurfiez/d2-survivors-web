// The leaderboard's storage (HOR-2716, docs/design/2026-10-24-leaderboards.md#storage-revised-24-oct): one JSON-lines
// file, and the index (src/leaderboard/board.ts) built from it in memory as the service starts. The VPS runs Node 20,
// which has no node:sqlite.
//
// Its lines, each one JSON object:
//  - `{"k":"names","ids":[…],…}`: the dictionary's ids in order (board.ts dict: what the summaries' numbers stand for)
//    and their names (a skill's, a unique's base, a merc's type); first, and again as a run brings new ones;
//  - `{"k":"day",…}`: a day's totals for a board and a class, for the runs past ROLL_DAYS (board.ts DayTotal);
//  - `{"k":"s",…}`: a run's summary, about 200 bytes, once it left every board's first 100 (board.ts retain);
//  - `{"k":"z","id":…,"s":{…},"z":…}`: a kept run, its summary and its whole record (version 2, record.ts) deflated,
//    about 3 KB: the service reads its summary as it starts and inflates the record only when it's asked for;
//  - `{"k":"c","key":…,"p":…,"c":…,"h":[[h,t,c,a,dn],…],"dm":…,"pre":[…],"pf":[…],"ad":…}`: a hero's chain heads
//    (HOR-3060, chains.ts; a held head's with a sixth, 1, HOR-5485), under her key, never her id, with the deaths her
//    chain holds and the steps that brought them (`pre`, their marks, or before HOR-6816 their fingerprints; `pf`, the
//    stretches their folds covered), and the latest date her records showed (`ad`, for the item check);
//    appended as a run or a death moves them, the last line a hero's the one that holds;
//  - `{"k":"kn","p":…,"c":…,"t":…}`: a player's furthest verified tier with a class, written by compaction, so one whose
//    runs rolled into the days still caps her claims;
//  - a chain or furthest tier line with `"m":1` is Hardcore's (HOR-3540), apart from Softcore's (board.ts hcChains);
//  - `{"k":"l","key":…,"p":…,"c":…,"ln":[…],"n":…,…}`: a Hardcore hero's life (HOR-3540, life.ts LifeState), under her
//    key: the latest fingerprints of her line, the run open, her tickets, why she doesn't rank, where she fell, the
//    ladder's numbers and their ceiling (`tp`, `rc`, `od`: HOR-3706); appended as a check-in, an act, a run's end or a death moves it, the last line a hero's the one
//    that holds;
//  - and, from before 24 Oct, a whole record as it was sent (version 1 or 2), read and rewritten as a kept run.
// A run comes in appended (a summary when it's no board's first 100 already, else its record). Compaction rewrites the
// file as the index has it (`compact`): as the service starts and once a day, into runs.jsonl.next, synced, then
// renamed over runs.jsonl, so a crash leaves one whole file or the other. A line that isn't one (a crash mid-write
// leaves half of one) is skipped and counted. A run's whole record is read back from its line when it's asked for.
import { closeSync, existsSync, fstatSync, fsyncSync, mkdirSync, openSync, readSync, renameSync, rmSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import type { StoredRun } from '../src/leaderboard/api.ts';
import { LeaderboardIndex, type DayTotal, type RunIndex, type Summary } from '../src/leaderboard/board.ts';
import { whyBits, type ChainHead, type HeroChain } from '../src/leaderboard/chains.ts';
import { LIFE_WHYS, LINE_KEPT, LIVE, TICKET, WHERE, type LifeDeath, type LifeState, type OpenRun } from '../src/leaderboard/life.ts';
import type { Why } from '../src/leaderboard/climb.ts';
import { boardKey, readStoredRun, RUN_ID } from '../src/leaderboard/record.ts';
import { CLASSES, MAX_TIER, type LbClass } from '../src/leaderboard/rules.ts';
import { MemoryChase, type ChaseRows } from './leaderboardChase.ts';
import { MemoryForge, type ForgeRows } from './leaderboardForge.ts';
import { MemoryChecks, type CheckRows } from './leaderboardChecks.ts';
import { MemoryWealth, type WealthRows } from './leaderboardWealth.ts';

export const RUNS_FILE = 'runs.jsonl';
/** Compaction's file, renamed over RUNS_FILE once it's whole and synced. */
export const NEXT_FILE = 'runs.jsonl.next';
export const COMPACT_EVERY = 86_400_000;

export type Spot = { at: number; length: number; compact: boolean };

/**
 * What the handler needs of storage: the index, a run's whole record by id ('gone' once only its summary stays), and a
 * hero's chain kept as the index now has it (HOR-3060).
 */
export interface RunStore {
  readonly index: RunIndex;
  add(run: StoredRun): void;
  read(id: string): StoredRun | 'gone' | null;
  /** A hero's chain kept as the index has it: Softcore's, or with `hc` Hardcore's (HOR-3540). */
  chain(key: string, hc?: boolean): void;
  /** A Hardcore hero's life kept as the index has it (HOR-3540). */
  life(key: string): void;
  /** Tier runs' checkpoints held by run id (HOR-5971, leaderboardChecks.ts): the database's table, or memory's. */
  readonly checks: CheckRows;
  /** Each save's wealth over time (HOR-6054, leaderboardWealth.ts): the database's table, or memory's. */
  readonly wealth: WealthRows;
  /** Each save's chase items by id (HOR-6135, leaderboardChase.ts): the database's table, or memory's. */
  readonly chase: ChaseRows;
  /** Each save's items' Forge records by id (HOR-6256, leaderboardForge.ts): the database's table, or memory's. */
  readonly forge: ForgeRows;
}

/** For the tests and the seed's dry run: everything in memory, kept as the file keeps it. */
export class MemoryStore implements RunStore {
  readonly index = new LeaderboardIndex();
  readonly checks = new MemoryChecks();
  readonly wealth = new MemoryWealth();
  readonly chase = new MemoryChase();
  readonly forge = new MemoryForge();
  private runs = new Map<string, StoredRun>();
  add(run: StoredRun) {
    if (!this.index.add(this.index.summarize(run))) return;
    this.runs.set(run.runId, run);
    for (const id of this.index.retain(boardKey(run.board, run.mode))) this.runs.delete(id);
  }
  read(id: string) {
    return this.runs.get(id) ?? (this.index.has(id) ? 'gone' : null);
  }
  chain() {
    // The index holds it.
  }
  life() {
    // The index holds it.
  }
}

/** A hero's chain line: Hardcore's marked `m` (HOR-3540). */
export const chainLine = (key: string, chain: HeroChain, hc = false) =>
  JSON.stringify({ k: 'c', key, p: chain.player, c: chain.cls, h: chain.heads.map((x) => [x.h, x.t, x.c, x.a, x.dn, ...(x.f ? [1] : [])]), ...(chain.dm && { dm: chain.dm, pre: chain.pre }), ...(chain.dm && chain.pf?.length && { pf: chain.pf }), ...(chain.ad && { ad: chain.ad }), ...(hc && { m: 1 }) });

/** A Hardcore hero's life line (HOR-3540), as the file keeps it. */
export function lifeLine(key: string, s: LifeState) {
  const o = s.open && { t: s.open.t, l: s.open.live, w: s.open.walked, a: s.open.at, ...(!s.open.seen && { u: 1 }) };
  return JSON.stringify({ k: 'l', key, p: s.player, c: s.cls, ...(s.name !== null && { nm: s.name }), ln: s.line, n: s.n, ...(o && { o }), tk: s.tickets, ...(s.why && { w: s.why }), ...(s.dead && { d: s.dead }), lv: s.level, x: s.xp, ...(s.deep && { dp: s.deep }), tp: [s.top.level, s.top.xp], ...(s.reach >= 0 && { rc: s.reach }), ...(s.odd && { od: 1 }), sn: s.seen, ...(s.run && { r: s.run }) });
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;

/** Where a dead hero fell, as a life line keeps it, or null. */
function readDeath(raw: unknown): LifeDeath | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const { difficulty, tier, act, side, at, by, skill, end } = raw as Record<string, unknown>;
  if (difficulty !== 'normal' && difficulty !== 'nightmare' && difficulty !== 'hell') return null;
  if (!isWhole(act, 5) || act < 1 || !isWhole(at, 1e11) || (tier !== undefined && !isWhole(tier, MAX_TIER))) return null;
  if ((side !== undefined && side !== 'cows' && side !== 'tristram') || (by !== undefined && !isText(by)) || (skill !== undefined && !isText(skill)) || (end !== undefined && end !== 'startOver')) return null;
  return { difficulty, ...(tier !== undefined && { tier: tier as number }), act, ...(side !== undefined && { side: side as LifeDeath['side'] }), at, ...(by !== undefined && { by: by as string }), ...(skill !== undefined && { skill: skill as string }), ...(end !== undefined && { end: 'startOver' as const }) };
}

/** A life line read back, or null. */
export function readLifeLine(raw: Record<string, unknown>): { key: string; state: LifeState } | null {
  const { key, p, c, nm, ln, n, o, tk, w, d, lv, x, dp = 0, tp = [1, 0], rc = -1, od, sn, r } = raw;
  if (!isHex(key) || !isHex(p) || !isClass(c) || (nm !== undefined && !isText(nm)) || !Array.isArray(ln) || !ln.length || ln.length > LINE_KEPT || !ln.every(isHex)) return null;
  if (!isWhole(n, 1e9) || !isWhole(tk, 1e9) || !isWhole(lv, 99) || typeof x !== 'number' || !Number.isFinite(x) || !isWhole(dp, MAX_TIER) || !isWhole(sn, 1e11)) return null;
  if (!Array.isArray(tp) || tp.length !== 2 || !isWhole(tp[0], 99) || tp[0] < 1 || typeof tp[1] !== 'number' || !Number.isFinite(tp[1]) || tp[1] < 0) return null;
  if (!(rc === -1 || isWhole(rc, MAX_TIER + 2)) || (od !== undefined && od !== 1)) return null;
  if (w !== undefined && !(LIFE_WHYS as readonly unknown[]).includes(w)) return null;
  if (r !== undefined && (typeof r !== 'string' || !RUN_ID.test(r))) return null;
  const dead = d === undefined ? undefined : readDeath(d);
  if (dead === null) return null;
  let open: OpenRun | null = null;
  if (o !== undefined) {
    if (typeof o !== 'object' || o === null || Array.isArray(o)) return null;
    const { t, l, w: walked, a, u } = o as Record<string, unknown>;
    const wheres = (v: unknown, form: RegExp): v is string[] => Array.isArray(v) && v.length <= 64 && v.every((s) => typeof s === 'string' && form.test(s));
    if (typeof t !== 'string' || !TICKET.test(t) || !wheres(l, LIVE) || !wheres(walked, WHERE) || !isWhole(a, 1e11) || (u !== undefined && u !== 1)) return null;
    open = { t, live: l, walked, at: a, seen: u === undefined };
  }
  return { key, state: { player: p, cls: c, name: nm === undefined ? null : (nm as string), line: ln as string[], n, open, tickets: tk, why: (w as LifeState['why']) ?? null, ...(dead && { dead }), level: lv, xp: x, deep: dp as number, top: { level: tp[0], xp: tp[1] }, reach: rc as number, ...(od === 1 && { odd: true as const }), seen: sn, ...(r !== undefined && { run: r as string }) } };
}

const isWhole = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
const isHex = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{16}$/.test(v);
/** A fold's stretch on a chain (chains.ts `HeroChain.pf`, HOR-6816): four finite numbers. */
const isSpan = (v: unknown): v is [number, number, number, number] => Array.isArray(v) && v.length === 4 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
const isClass = (v: unknown): v is LbClass => (CLASSES as readonly unknown[]).includes(v);

/** A hero's chain line read back (`hc`: Hardcore's, HOR-3540), or null. */
export function readChainLine(raw: Record<string, unknown>): { key: string; chain: HeroChain; hc: boolean } | null {
  const { key, p, c, h, dm = 0, pre = [], pf = [], ad = 0, m } = raw;
  if (!isHex(key) || !isHex(p) || !isClass(c) || !Array.isArray(h) || h.length > 64 || !isWhole(dm, 1e9) || !Array.isArray(pre) || pre.length > 1024 || !pre.every(isHex) || !Array.isArray(pf) || pf.length > 64 || !pf.every(isSpan) || !isWhole(ad, 1e12) || (m !== undefined && m !== 1)) return null;
  const heads: ChainHead[] = [];
  for (const x of h) {
    if (!Array.isArray(x) || (x.length !== 5 && !(x.length === 6 && x[5] === 1)) || !isHex(x[0]) || !isWhole(x[1], MAX_TIER) || !isWhole(x[2], 1e12) || !isWhole(x[3], 1e12) || !isWhole(x[4], 1e9)) return null;
    heads.push({ h: x[0], t: x[1], c: x[2], a: x[3], dn: x[4], ...(x[5] === 1 && { f: 1 as const }) });
  }
  return { key, chain: { player: p, cls: c, heads, dm, pre, ...(pf.length && { pf }), ...(ad && { ad }) }, hc: m === 1 };
}

/** A kept run's line: its summary, and its record deflated. */
const recordLine = (index: LeaderboardIndex, run: StoredRun, s: Summary) => JSON.stringify({ k: 'z', id: run.runId, s: index.summaryLine(s), z: deflateRawSync(JSON.stringify(run)).toString('base64') });

/** A whole record's line read back: deflated, or a whole record as it was stored before 24 Oct. */
export function readRecordLine(raw: Record<string, unknown>): StoredRun | null {
  if (raw.k === 'z') {
    if (typeof raw.z !== 'string') return null;
    try {
      return readStoredRun(JSON.parse(inflateRawSync(Buffer.from(raw.z, 'base64')).toString('utf8'))) as StoredRun | null;
    } catch {
      return null;
    }
  }
  return raw.k === undefined ? (readStoredRun(raw) as StoredRun | null) : null;
}

export const isDay = (raw: Record<string, unknown>) =>
  typeof raw.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.day) && typeof raw.board === 'string' && (CLASSES as readonly unknown[]).includes(raw.class) && ['runs', 'flagged', 'tier', 'tierClean', 'best', 'bestClean'].every((k) => Number.isInteger(raw[k]));

export interface FileStoreOptions {
  now?: () => number;
  /** For the tests: called as compaction is about to rename its file into place (a crash there). */
  beforeRename?: () => void;
}

/**
 * The lines of the runs file `fd` from byte `from` on, each to `onLine` with where it starts; a last line with no
 * newline yet (a write cut short, or one still being written) is left for the next read. Gives back where the read
 * stopped, after the last whole line, and whether a part line was left (HOR-4106: the statistics' worker reads on from it).
 */
export function readRunsLines(fd: number, from: number, onLine: (line: Buffer, at: number) => void): { end: number; partial: boolean } {
  let offset = from;
  let carry = Buffer.alloc(0);
  const chunk = Buffer.alloc(1 << 20);
  for (;;) {
    const read = readSync(fd, chunk, 0, chunk.length, offset + carry.length);
    if (read === 0) break;
    const data = Buffer.concat([carry, chunk.subarray(0, read)]);
    let start = 0;
    for (let nl = data.indexOf(10, start); nl >= 0; nl = data.indexOf(10, start)) {
      onLine(data.subarray(start, nl), offset + start);
      start = nl + 1;
    }
    offset += start;
    carry = Buffer.from(data.subarray(start));
  }
  return { end: offset, partial: carry.length > 0 };
}

/**
 * One line of the runs file into `index`, as the store reads it as it starts: false for one that isn't anything.
 * `kept` hears where each kept run's line lies.
 */
export function indexRunsLine(index: LeaderboardIndex, line: Buffer, at: number, kept?: (id: string, spot: Spot) => void) {
  if (!line.length) return true;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(line.toString('utf8'));
  } catch {
    return false;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return false;
  if (raw.k === 'names') {
    if (Array.isArray(raw.ids)) for (const id of raw.ids) if (typeof id === 'string') index.code(id);
    for (const part of ['skills', 'passives', 'uniques', 'mercs'] as const) {
      const names = raw[part];
      if (typeof names === 'object' && names !== null) for (const [id, name] of Object.entries(names)) if (typeof name === 'string') index.names[part][id] ??= name;
    }
    return true;
  }
  if (raw.k === 'c') {
    const read = readChainLine(raw);
    if (!read) return false;
    (read.hc ? index.hcChains : index.chains).put(read.key, read.chain);
    return true;
  }
  if (raw.k === 'kn') {
    if (!isHex(raw.p) || !isClass(raw.c) || !isWhole(raw.t, MAX_TIER) || (raw.m !== undefined && raw.m !== 1)) return false;
    (raw.m === 1 ? index.hcChains : index.chains).learn(raw.p, raw.c, raw.t);
    return true;
  }
  if (raw.k === 'l') {
    const read = readLifeLine(raw);
    if (!read) return false;
    index.lives.set(read.key, read.state);
    return true;
  }
  if (raw.k === 'day') {
    if (!isDay(raw)) return false;
    const { day, board, class: cls, runs, flagged, tier, tierClean, best, bestClean } = raw as unknown as DayTotal;
    index.addDay({ day, board, class: cls, runs, flagged, tier, tierClean, best, bestClean });
    return true;
  }
  if (raw.k === 's') {
    const s = index.readSummaryLine(raw);
    if (!s) return false;
    index.add(s, false);
    return true;
  }
  // A kept run: its summary read, its record left deflated till it's asked for.
  if (raw.k === 'z' && typeof raw.s === 'object' && raw.s !== null && typeof raw.z === 'string') {
    const s = index.readSummaryLine(raw.s as Record<string, unknown>);
    if (!s || s.id !== raw.id) return false;
    if (index.add(s)) kept?.(s.id, { at, length: line.length, compact: true });
    return true;
  }
  const run = readRecordLine(raw);
  if (!run) return false;
  if (index.add(index.summarize(run))) kept?.(run.runId, { at, length: line.length, compact: false });
  return true;
}

/** The file on disk: `dir`/runs.jsonl, opened for appending, its kept runs' lines indexed by byte offset. */
export class FileStore implements RunStore {
  readonly index = new LeaderboardIndex();
  /** The checkpoints held (HOR-5971): in memory, gone with a restart. The file keeps none. */
  readonly checks = new MemoryChecks();
  /** Each save's wealth (HOR-6054): in memory, gone with a restart. */
  readonly wealth = new MemoryWealth();
  /** Each save's chase items (HOR-6135): in memory, gone with a restart. */
  readonly chase = new MemoryChase();
  /** Each save's items' Forge records (HOR-6256): in memory, gone with a restart. */
  readonly forge = new MemoryForge();
  /** Lines that weren't anything, as the file was read. */
  readonly skipped: number;
  private dir: string;
  private fd: number;
  /** Each kept run's line: where, how long, and whether it's already a kept run's (else a record from before). */
  private where = new Map<string, Spot>();
  private end = 0;
  private now: () => number;
  private beforeRename?: () => void;
  private compactedAt = 0;

  constructor(dir: string, options: FileStoreOptions = {}) {
    this.dir = dir;
    this.now = options.now ?? Date.now;
    this.beforeRename = options.beforeRename;
    mkdirSync(dir, { recursive: true });
    // A compaction a crash cut short: its file is half of one, and the old file is whole.
    rmSync(join(dir, NEXT_FILE), { force: true });
    const path = join(dir, RUNS_FILE);
    if (!existsSync(path)) closeSync(openSync(path, 'a', 0o600));
    this.fd = openSync(path, 'a+');
    this.end = fstatSync(this.fd).size;
    this.skipped = this.load();
    this.index.retainAll();
    for (const id of [...this.where.keys()]) if (!this.index.kept.has(id)) this.where.delete(id);
    this.compact();
  }

  /** Reads every line into the index; returns how many lines were skipped. */
  private load() {
    let skipped = 0;
    const { partial } = readRunsLines(this.fd, 0, (line, at) => {
      if (!indexRunsLine(this.index, line, at, (id, spot) => this.where.set(id, spot))) skipped++;
    });
    // A last line with no newline is a write cut short: skipped (compaction leaves it out).
    return skipped + (partial ? 1 : 0);
  }

  private append(text: string): Spot {
    const line = Buffer.from(`${text}\n`, 'utf8');
    writeSync(this.fd, line);
    const spot = { at: this.end, length: line.length - 1, compact: true };
    this.end += line.length;
    return spot;
  }

  /** The dictionary's ids from `from` on, and every name, as a names line. */
  private namesLine(from = 0) {
    const ids = this.index.dict.slice(from);
    const { names } = this.index;
    if (!from) return JSON.stringify({ k: 'names', ids, ...names });
    // The new ids' names only (a merc's type is a handful, kept whole).
    const only = (part: Record<string, string>) => Object.fromEntries(ids.filter((id) => Object.hasOwn(part, id)).map((id) => [id, part[id]]));
    return JSON.stringify({ k: 'names', ids, skills: only(names.skills), passives: only(names.passives), uniques: only(names.uniques), mercs: names.mercs });
  }

  add(run: StoredRun) {
    if (this.index.has(run.runId)) return;
    const from = this.index.dict.length;
    const s = this.index.summarize(run);
    this.index.add(s);
    // New ids first, so the line after them reads as the file grows.
    if (this.index.dict.length > from) this.append(this.namesLine(from));
    const dropped = this.index.retain(boardKey(run.board, run.mode));
    for (const id of dropped) this.where.delete(id);
    // No board's first 100 even as it comes: its summary alone.
    if (dropped.includes(run.runId)) this.append(JSON.stringify({ k: 's', ...this.index.summaryLine(s) }));
    else this.where.set(run.runId, this.append(recordLine(this.index, run, s)));
    if (this.now() - this.compactedAt >= COMPACT_EVERY) this.compact();
  }

  /** A hero's chain, as the index has it now, onto the file: Softcore's, or with `hc` Hardcore's (HOR-3540). */
  chain(key: string, hc = false) {
    const chain = (hc ? this.index.hcChains : this.index.chains).chainOf(key);
    if (chain) this.append(chainLine(key, chain, hc));
  }

  /** A Hardcore hero's life, as the index has it now, onto the file (HOR-3540). */
  life(key: string) {
    const state = this.index.lives.get(key);
    if (state) this.append(lifeLine(key, state));
  }

  /** A kept run's line as the file has it. */
  private lineOf(spot: Spot) {
    const buffer = Buffer.alloc(spot.length);
    readSync(this.fd, buffer, 0, spot.length, spot.at);
    return buffer;
  }

  read(id: string): StoredRun | 'gone' | null {
    const spot = this.where.get(id);
    if (!spot) return this.index.has(id) ? 'gone' : null;
    try {
      return readRecordLine(JSON.parse(this.lineOf(spot).toString('utf8')));
    } catch {
      return null;
    }
  }

  /**
   * Rewrites the file as the index has it: the names, the days past ROLL_DAYS (summaries rolled up now), then each run
   * oldest first, a kept one's record deflated and every other its summary. Into NEXT_FILE, synced, then renamed over
   * RUNS_FILE and the folder synced: a crash leaves the old file or the new one, whole. Returns the file's size.
   */
  compact() {
    const now = this.now();
    this.compactedAt = now;
    this.index.rollUp(now);
    const next = join(this.dir, NEXT_FILE);
    const fd = openSync(next, 'w', 0o600);
    const where = new Map<string, Spot>();
    let end = 0;
    let batch: Buffer[] = [];
    let size = 0;
    const flush = () => {
      if (!batch.length) return;
      writeSync(fd, Buffer.concat(batch));
      batch = [];
      size = 0;
    };
    const put = (text: string | Buffer): Spot => {
      const line = Buffer.concat([typeof text === 'string' ? Buffer.from(text, 'utf8') : text, Buffer.from('\n')]);
      batch.push(line);
      size += line.length;
      const spot = { at: end, length: line.length - 1, compact: true };
      end += line.length;
      if (size > 1 << 20) flush();
      return spot;
    };
    try {
      put(this.namesLine());
      for (const day of this.index.days.values()) put(JSON.stringify({ k: 'day', ...day }));
      for (const [key, chain] of this.index.chains.chains()) put(chainLine(key, chain));
      for (const { player, cls, tier } of this.index.chains.knowns()) put(JSON.stringify({ k: 'kn', p: player, c: cls, t: tier }));
      for (const [key, chain] of this.index.hcChains.chains()) put(chainLine(key, chain, true));
      for (const { player, cls, tier } of this.index.hcChains.knowns()) put(JSON.stringify({ k: 'kn', p: player, c: cls, t: tier, m: 1 }));
      for (const [key, state] of this.index.lives.entries()) put(lifeLine(key, state));
      for (const s of this.index.summaries()) {
        const spot = this.index.kept.has(s.id) ? this.where.get(s.id) : undefined;
        // A kept run's line as it is; a record from before 24 Oct rewritten as one.
        if (spot?.compact) {
          where.set(s.id, put(this.lineOf(spot)));
          continue;
        }
        const run = spot ? this.read(s.id) : null;
        if (run && run !== 'gone') where.set(s.id, put(recordLine(this.index, run, s)));
        else {
          // A kept run whose line won't read is kept no more: its summary stays.
          this.index.kept.delete(s.id);
          put(JSON.stringify({ k: 's', ...this.index.summaryLine(s) }));
        }
      }
      flush();
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    this.beforeRename?.();
    renameSync(next, join(this.dir, RUNS_FILE));
    try {
      const folder = openSync(this.dir, 'r');
      fsyncSync(folder);
      closeSync(folder);
    } catch {
      // A filesystem that can't sync a folder (some can't): the rename stands.
    }
    closeSync(this.fd);
    this.fd = openSync(join(this.dir, RUNS_FILE), 'a+');
    this.where = where;
    this.end = end;
    return end;
  }

  /**
   * Runs' reasons for being unverified as they stand now (the old service's re-check tool): each one's summary, and its
   * kept record's line written again, then the file compacted. Gives back the ids it held.
   */
  reverify(why: Map<string, Why[]>) {
    const done: string[] = [];
    for (const [id, reasons] of why) {
      const run = this.read(id);
      if (!this.index.reverify(id, whyBits(reasons))) continue;
      done.push(id);
      if (!run || run === 'gone') continue;
      const { unverified: _, ...rest } = run;
      this.where.set(id, this.append(recordLine(this.index, { ...rest, ...(reasons.length && { unverified: reasons }) }, this.index.get(id)!)));
    }
    if (done.length) this.compact();
    return done;
  }

  /**
   * Removes runs by id (a player's request) and compacts, so their lines leave the file
   * at once. Gives back the ids it held.
   */
  remove(ids: Iterable<string>) {
    const gone = this.index.remove(ids);
    for (const id of gone) this.where.delete(id);
    if (gone.length) this.compact();
    return gone;
  }

  /**
   * The players' Hardcore heroes' lives go (HOR-3540: a removal on request), then compacted.
   * A hero's life holds no run: her runs go by their ids. How many went.
   */
  forgetLives(players: Set<string>) {
    const before = this.index.lives.size;
    this.index.lives.forget(players);
    const gone = before - this.index.lives.size;
    if (gone) this.compact();
    return gone;
  }

  /** The Terror boards wiped (LeaderboardIndex.wipeTiers, HOR-3096), then compacted: what went leaves the file at once. */
  wipeTiers() {
    const gone = this.index.wipeTiers();
    for (const id of gone.runs) this.where.delete(id);
    this.compact();
    return gone;
  }

  close() {
    closeSync(this.fd);
  }
}
