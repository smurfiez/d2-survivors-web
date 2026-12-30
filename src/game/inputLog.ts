// An act's input log (HOR-7086, docs/design/2026-11-06-online-heroes.md §5-6): what a server needs to play an act
// again in Node and prove it. The act is the unit of proof: a log holds one act, from its start to its end.
//
// What a log holds:
//   - its header: the build and the game data's hash it was played on, the run's seed and the act's (the generator's
//     state as the act began, SimRandom.actBegan), how the act began (the hero's save as the run started, and the page's
//     run parameters), and the run's view, field policy and lockstep (HOR-1650);
//   - every tick's turn (intent.ts): the move, a click and a held button as world points, SHOW ITEMS held, the view when
//     it changed, and the commands taken before it (commands.ts), a level-up's card, a potion, a piece of gear;
//   - the world's checksum (checksum.ts) at the act's start and every BATCH_TICKS ticks (30 s), with a few plain numbers
//     beside it, so a replay names the first boundary where it parts and what parted.
//
// The turns are binary and delta-coded: a byte of flags a tick, the move and the points as changes from the last ones
// in whole units, and a run of ticks with nothing new as one byte. So the live game plays the same whole units the log
// keeps, the intent is rounded where it's sampled (quantizeIntent): a move to 1/16384 a side, a point to 1/8 of a
// world unit, both far below a pixel.
import type { Command } from './commands.ts';
import type { Checksum } from './checksum.ts';
import { SECTIONS } from './checksum.ts';
import { clampMoveVector } from './anticheatGuards.ts';
import type { Intent, Point } from './intent.ts';

/**
 * 3 since the checksum's build and allies sections (HOR-7090): a boundary holds eight sections' hashes, not six. 4 since
 * an online run's clock stops are logged (HOR-7466, commands.ts `stop`): a log of 3 has none, and the server's credit
 * for its stop time reads them.
 */
export const LOG_VERSION = 4;
/** Ticks between two of a log's checksums: 30 s at 30 ticks a second, the online run's batch (design §5). */
export const BATCH_TICKS = 900;
/** A move's side in whole units: 1 is MOVE_UNIT. */
export const MOVE_UNIT = 16384;
/** A world point's whole units a world unit. */
export const POINT_UNIT = 8;
const MAGIC = [0x44, 0x32, 0x53, 0x4c]; // "D2SL"

// `|| 0`: a stick barely left of centre rounds to -0, which the log keeps as 0; the live game plays the 0 too, or the
// hero's facing keeps the -0 for a tick and the world's checksum parts from its replay's (HOR-7090).
const roundPoint = (v: number) => Math.round(v * POINT_UNIT) / POINT_UNIT || 0;
const roundAt = (p: Point): Point => ({ x: roundPoint(p.x), y: roundPoint(p.y) });

/**
 * A move on the log's grid (MOVE_UNIT a side), inside the unit circle: `clampMoveVector` first, then the sides rounded,
 * and a pair whose rounding leaves it just past a unit (15163/16384 and -6208/16384 is 1.000038 of one) steps its larger
 * side back a unit until it fits. `Game.update`'s clamp moves no quantized move, so the run plays exactly the value a
 * log keeps and a replay reads back (there, a clamped move rounded again after the clamp parted at its first turn).
 */
function roundMove(move: { x: number; y: number }): { x: number; y: number } {
  const c = clampMoveVector(move);
  let x = Math.round(c.x * MOVE_UNIT) || 0;
  let y = Math.round(c.y * MOVE_UNIT) || 0;
  while (x * x + y * y > MOVE_UNIT * MOVE_UNIT) {
    if (Math.abs(x) >= Math.abs(y)) x -= Math.sign(x);
    else y -= Math.sign(y);
  }
  return { x: x / MOVE_UNIT, y: y / MOVE_UNIT };
}

/** The intent in the whole units a log keeps (Game.sampleIntent rounds every one, logged or not). */
export function quantizeIntent(intent: Intent): Intent {
  const out: Intent = { move: roundMove(intent.move) };
  if (intent.press) out.press = roundAt(intent.press);
  if (intent.hold) out.hold = roundAt(intent.hold);
  if (intent.touch) out.touch = true;
  if (intent.loot) out.loot = true;
  if (intent.view) out.view = intent.view;
  if (intent.press && intent.hit) out.hit = intent.hit;
  return out;
}

/** How the act's run began, for a replay to begin it the same way. */
export interface ActStart {
  /**
   * 'run': a run started fresh, from the hero's save as it started. 'continue': CONTINUE at the campfire, the save's
   * saved run started over at its act (resume.ts restoreRun).
   */
  kind: 'run' | 'continue';
  /** The class playing. */
  cls?: string;
  /** The page's query the run was played under (its class, difficulty or tier, and the harness's ?god, ?slots...). */
  query: string;
  /** The save as the run started (saveSeal.ts sealedJson): her gear, Charsi's ranks, her mercenary. */
  save: string;
  /** Options' AUTO STATS as the act began (autoStats.ts): banked stat points placed by themselves. */
  autoStats?: boolean;
  /** Options' PULL LOOT as the act began (endPull.ts, HOR-8113): absent while it's on, as it was before it could be off. */
  endPull?: false;
  /** Options' AUTO OPEN CHESTS as the act began (openChests.ts): absent while it's on, as PULL LOOT's is. */
  openChests?: false;
  /** The page's storage key the save lives under (saveMode.ts saveKeys): Softcore's or Hardcore's. */
  key: string;
  /** False where walking up to the act's smith doesn't open her window (Game.walkUpTrade: the balance harness's runs). */
  trade?: false;
}

export interface ActHeader {
  version: typeof LOG_VERSION;
  /** build.ts BUILD_ID: the code that must replay it. */
  build: string;
  /** dataHash.ts: the game data it was played on. */
  data: string;
  /** The run's seed (simRandom.ts runSeed). */
  runSeed: number;
  /** World.act, and the stream the act's numbers come from (Game.actStream). */
  act: number;
  stream: number;
  /** The act's seed: the generator's state as the act began (SimRandom.actBegan). */
  seed: number;
  start: ActStart;
  /**
   * An online run's act (HOR-7089): the run's id on the server, its kind, and the act's seed the server handed out,
   * which SimRandom.actBegan mixed in; a replay begins the act from it (phase 6). A Terror run's the waypoint's offer it
   * took (`offer`, HOR-7755), which its replay takes again: the act alone can't tell the Moo Moo Farm or an Uber level
   * from a plain offer in the same act. Absent offline. `rows` (HOR-8160) says `offer` is the row taken (cowLevel.ts
   * offersShown: a key or organ set's row past the three offers); without it, a build before turned an offer into the
   * set's (tools/replay/start.ts legacyOffer).
   */
  online?: { run: string; kind: string; actSeed: number; tier: number | null; offer?: number; rows?: true };
  /** The run's view as the act began (World.view), its field policy and lockstep (HOR-1650). */
  view: { halfW: number; halfH: number };
  field: string;
  lockstep: boolean;
  /**
   * The page's engine family (HOR-8091, online/platform.ts: `webkit/ios`, `blink/desktop`...), on the header an online
   * run's batch carries alone (Game.ts beginActLog): the owner counts refusals by it, the
   * server marks a phone's page as another app's copy (HOR-9404), and no replay reads it.
   */
  platform?: string;
  /**
   * The page's session as the act began (HOR-8849, online/pageSession.ts): seconds since it loaded, the online runs begun
   * on it, the saves sync loaded again and the times it hid; on an online batch's header alone, as `platform`. No replay
   * reads it.
   */
  session?: { up: number; runs: number; reloads: number; hidden: number };
}

/** A few plain numbers beside a checksum: what a report says when two worlds part. */
export interface Seen {
  kills: number;
  level: number;
  xp: number;
  gold: number;
  life: number;
  x: number;
  y: number;
  enemies: number;
  pickups: number;
  missiles: number;
}
const SEEN: (keyof Seen)[] = ['kills', 'level', 'xp', 'gold', 'life', 'x', 'y', 'enemies', 'pickups', 'missiles'];

/** The world's checksum after `tick` ticks of the act (0: as it began, its first commands done). */
export interface Boundary {
  tick: number;
  sum: Checksum;
  seen: Seen;
}

export interface LoggedTurn {
  intent: Intent;
  /** The commands taken before this tick stepped (commands.ts). */
  commands?: Command[];
}

export interface ActLog {
  header: ActHeader;
  turns: LoggedTurn[];
  boundaries: Boundary[];
  /** Commands taken after the act's last tick (into the portal, out of the smith's window). */
  tail: Command[];
  /**
   * The run's acts before this one, in order, from the run's start (ActStart): a replay plays them through first to
   * bring this act's start about (her life, minions, buffs, timers, the run ids handed out), derived, never claimed,
   * and checks their checksums as it passes them: one that parts refuses the whole run. Empty for a run's first act.
   */
  prior: PriorAct[];
}

/** An act of the run before the one a log proves: its turns, its checksums and the commands after its last tick. */
export interface PriorAct {
  turns: LoggedTurn[];
  boundaries: Boundary[];
  tail: Command[];
}

// ——— Bytes ———

class Bytes {
  buf = new Uint8Array(1024);
  length = 0;
  private room(n: number) {
    if (this.length + n <= this.buf.length) return;
    const next = new Uint8Array(Math.max(this.buf.length * 2, this.length + n));
    next.set(this.buf.subarray(0, this.length));
    this.buf = next;
  }
  byte(b: number) {
    this.room(1);
    this.buf[this.length++] = b;
  }
  /** An unsigned integer, seven bits a byte. */
  varint(n: number) {
    if (!Number.isSafeInteger(n) || n < 0) throw new Error(`varint out of range: ${n}`);
    while (n >= 0x80) {
      this.byte((n % 0x80) | 0x80);
      n = Math.floor(n / 0x80);
    }
    this.byte(n);
  }
  /** A signed integer, zigzagged. */
  zigzag(n: number) {
    this.varint(n < 0 ? -2 * n - 1 : 2 * n);
  }
  f64(v: number) {
    this.room(8);
    new DataView(this.buf.buffer, this.buf.byteOffset + this.length, 8).setFloat64(0, v);
    this.length += 8;
  }
  u32(v: number) {
    this.room(4);
    new DataView(this.buf.buffer, this.buf.byteOffset + this.length, 4).setUint32(0, v >>> 0);
    this.length += 4;
  }
  raw(b: Uint8Array) {
    this.room(b.length);
    this.buf.set(b, this.length);
    this.length += b.length;
  }
  text(s: string) {
    const b = new TextEncoder().encode(s);
    this.varint(b.length);
    this.raw(b);
  }
  done() {
    return this.buf.slice(0, this.length);
  }
}

class Reader {
  at = 0;
  readonly buf: Uint8Array;
  constructor(buf: Uint8Array) {
    this.buf = buf;
  }
  get left() {
    return this.buf.length - this.at;
  }
  byte() {
    if (this.at >= this.buf.length) throw new Error('the log ends early');
    return this.buf[this.at++];
  }
  varint() {
    let n = 0;
    let scale = 1;
    for (;;) {
      const b = this.byte();
      n += (b & 0x7f) * scale;
      if (b < 0x80) return n;
      scale *= 0x80;
      if (scale > 2 ** 56) throw new Error('a varint runs on');
    }
  }
  zigzag() {
    const n = this.varint();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  }
  f64() {
    const v = new DataView(this.buf.buffer, this.buf.byteOffset + this.at, 8).getFloat64(0);
    this.at += 8;
    return v;
  }
  u32() {
    const v = new DataView(this.buf.buffer, this.buf.byteOffset + this.at, 4).getUint32(0);
    this.at += 4;
    return v;
  }
  text() {
    const n = this.varint();
    if (n > this.left) throw new Error('the log ends early');
    const s = new TextDecoder().decode(this.buf.subarray(this.at, this.at + n));
    this.at += n;
    return s;
  }
}

// A turn's flags. A byte with the top bit set is a run: (byte & 0x7f) + 1 ticks with nothing new.
const MOVE = 1;
const PRESS = 2;
const HOLD_TOGGLE = 4;
const HOLD_AT = 8;
const COMMANDS = 16;
/** A second byte of what's rare follows: */
const EXTRA = 32;
const RUN = 0x80;
// The second byte's: the view changed, the press was a touch's, SHOW ITEMS was pressed or let go.
const VIEW = 1;
const TOUCH = 2;
const LOOT_TOGGLE = 4;
/** What the press landed on (Intent.hit, HOR-7757): a kind (HIT_KINDS), then its index where it has one. */
const HIT = 8;
const HIT_KINDS = ['none', 'item', 'shrine', 'gibbet', 'portal'] as const;

/** The turns' state a writer and a reader both carry: the last move, whether a button or SHOW ITEMS is held, the last point. */
interface TurnState {
  mx: number;
  my: number;
  held: boolean;
  loot: boolean;
  /** The last point written, a press's or a hold's, in whole units. */
  px: number;
  py: number;
}
const freshState = (): TurnState => ({ mx: 0, my: 0, held: false, loot: false, px: 0, py: 0 });

/** Writes turns one by one, delta-coded (the module's header). */
export class TurnWriter {
  private readonly out = new Bytes();
  private readonly state = freshState();
  /** Ticks with nothing new not yet written. */
  private idle = 0;
  count = 0;

  write(intent: Intent, commands: readonly Command[] = []) {
    this.count++;
    const s = this.state;
    const mx = Math.round(intent.move.x * MOVE_UNIT);
    const my = Math.round(intent.move.y * MOVE_UNIT);
    let flags = 0;
    if (mx !== s.mx || my !== s.my) flags |= MOVE;
    if (intent.press) flags |= PRESS;
    if (!!intent.hold !== s.held) flags |= HOLD_TOGGLE;
    if (commands.length) flags |= COMMANDS;
    let extra = 0;
    if (intent.view) extra |= VIEW;
    if (intent.press && intent.touch) extra |= TOUCH;
    if (!!intent.loot !== s.loot) extra |= LOOT_TOGGLE;
    if (intent.press && intent.hit) extra |= HIT;
    if (extra) flags |= EXTRA;
    // Where the press leaves the last point, the hold is said apart only where it's elsewhere.
    const press = intent.press && { x: Math.round(intent.press.x * POINT_UNIT), y: Math.round(intent.press.y * POINT_UNIT) };
    const hold = intent.hold && { x: Math.round(intent.hold.x * POINT_UNIT), y: Math.round(intent.hold.y * POINT_UNIT) };
    const anchor = press ?? { x: s.px, y: s.py };
    if (hold && (hold.x !== anchor.x || hold.y !== anchor.y)) flags |= HOLD_AT;
    if (!flags) {
      this.idle++;
      return;
    }
    this.flushIdle();
    const o = this.out;
    o.byte(flags);
    if (extra) o.byte(extra);
    s.loot = !!intent.loot;
    if (flags & MOVE) {
      o.zigzag(mx - s.mx);
      o.zigzag(my - s.my);
      s.mx = mx;
      s.my = my;
    }
    if (press) {
      o.zigzag(press.x - s.px);
      o.zigzag(press.y - s.py);
      s.px = press.x;
      s.py = press.y;
    }
    s.held = !!hold;
    if (hold && flags & HOLD_AT) {
      o.zigzag(hold.x - s.px);
      o.zigzag(hold.y - s.py);
      s.px = hold.x;
      s.py = hold.y;
    }
    if (intent.view) {
      o.f64(intent.view.halfW);
      o.f64(intent.view.halfH);
    }
    if (extra & HIT) {
      const hit = intent.hit!;
      const kind = HIT_KINDS.findIndex((k) => k in hit);
      o.varint(kind);
      const n = 'item' in hit ? hit.item : 'shrine' in hit ? hit.shrine : 'portal' in hit ? hit.portal : null;
      if (n !== null) o.varint(n);
    }
    if (commands.length) {
      o.varint(commands.length);
      for (const c of commands) o.text(JSON.stringify(c));
    }
  }

  private flushIdle() {
    while (this.idle > 0) {
      const n = Math.min(this.idle, 128);
      this.out.byte(RUN | (n - 1));
      this.idle -= n;
    }
  }

  bytes() {
    this.flushIdle();
    return this.out.done();
  }
}

/** The turns written by TurnWriter, read back. */
export function readTurns(bytes: Uint8Array, count: number): LoggedTurn[] {
  const r = new Reader(bytes);
  const s = freshState();
  const turns: LoggedTurn[] = [];
  const unit = (n: number) => n / POINT_UNIT;
  const current = (press?: Point, extra?: Partial<Intent>, commands?: Command[]): LoggedTurn => {
    const intent: Intent = { move: { x: s.mx / MOVE_UNIT, y: s.my / MOVE_UNIT } };
    if (press) intent.press = press;
    if (s.held) intent.hold = { x: unit(s.px), y: unit(s.py) };
    if (s.loot) intent.loot = true;
    Object.assign(intent, extra);
    return commands?.length ? { intent, commands } : { intent };
  };
  while (turns.length < count) {
    const flags = r.byte();
    if (flags & RUN) {
      const n = (flags & 0x7f) + 1;
      for (let i = 0; i < n; i++) turns.push(current());
      continue;
    }
    const more = flags & EXTRA ? r.byte() : 0;
    if (more & LOOT_TOGGLE) s.loot = !s.loot;
    if (flags & MOVE) {
      s.mx += r.zigzag();
      s.my += r.zigzag();
    }
    let press: Point | undefined;
    if (flags & PRESS) {
      s.px += r.zigzag();
      s.py += r.zigzag();
      press = { x: unit(s.px), y: unit(s.py) };
    }
    if (flags & HOLD_TOGGLE) s.held = !s.held;
    if (flags & HOLD_AT) {
      if (!s.held) throw new Error('a hold moved with no button held');
      s.px += r.zigzag();
      s.py += r.zigzag();
    }
    const extra: Partial<Intent> = {};
    if (more & TOUCH) extra.touch = true;
    if (more & VIEW) extra.view = { halfW: r.f64(), halfH: r.f64() };
    if (more & HIT) {
      const kind = HIT_KINDS[r.varint()];
      if (!kind) throw new Error('a press landed on something no log names');
      extra.hit = kind === 'none' ? { none: true } : kind === 'gibbet' ? { gibbet: true } : kind === 'item' ? { item: r.varint() } : kind === 'shrine' ? { shrine: r.varint() } : { portal: r.varint() };
    }
    let commands: Command[] | undefined;
    if (flags & COMMANDS) {
      const n = r.varint();
      commands = [];
      for (let i = 0; i < n; i++) commands.push(JSON.parse(r.text()));
    }
    turns.push(current(press, extra, commands));
  }
  if (turns.length > count || r.left) throw new Error(`the turns don't add up to the log's ${count} ticks`);
  return turns;
}

/**
 * An act's log as it's played: the header as it began, then a turn a tick and a checksum every BATCH_TICKS. Game holds
 * one while it records (Game.inputLog).
 */
export class ActRecorder {
  private readonly turns = new TurnWriter();
  private readonly boundaries: Boundary[] = [];
  private pending: Command[] = [];
  /** Ticks stepped. */
  ticks = 0;
  readonly header: ActHeader;
  /** Each turn as it's written, with the commands before it: an online run's batches (online/run.ts, HOR-7089). */
  onTurn: ((intent: Intent, commands: readonly Command[]) => void) | null = null;

  constructor(header: ActHeader) {
    this.header = header;
  }

  /** A command taken now, before the next tick. */
  command(c: Command) {
    this.pending.push(c);
  }

  /** The tick about to step, with its intent: the commands since the last go with it. Before the first, the start. */
  turn(intent: Intent, sum: () => Checksum, seen: () => Seen) {
    if (this.ticks === 0) this.boundaries.push({ tick: 0, sum: sum(), seen: seen() });
    this.turns.write(intent, this.pending);
    this.onTurn?.(intent, this.pending);
    this.pending = [];
  }

  /** The tick has stepped: the checksum at each boundary. */
  stepped(sum: () => Checksum, seen: () => Seen) {
    this.ticks++;
    if (this.ticks % BATCH_TICKS === 0) this.boundaries.push({ tick: this.ticks, sum: sum(), seen: seen() });
  }

  /** The act is over: its last checksum where it ended between two boundaries, and the log. */
  finish(sum: () => Checksum, seen: () => Seen): ActLog & { turnBytes: Uint8Array } {
    // Ended inside a tick (the portal takes her in mid-step, Game.travel): that tick's turn is written, and it counts.
    this.ticks = this.turns.count;
    if (this.ticks % BATCH_TICKS !== 0 || !this.boundaries.length) this.boundaries.push({ tick: this.ticks, sum: sum(), seen: seen() });
    const turnBytes = this.turns.bytes();
    return { header: this.header, turns: readTurns(turnBytes, this.ticks), boundaries: [...this.boundaries], tail: this.pending, prior: [], turnBytes };
  }
}

/** A log as bytes: "D2SL", its version, the header, the turns and the boundaries. */
/** An act's turns, checksums and tail into `o`. */
function writeAct(o: Bytes, act: PriorAct) {
  const turns = new TurnWriter();
  for (const t of act.turns) turns.write(t.intent, t.commands);
  const turnBytes = turns.bytes();
  o.varint(act.turns.length);
  o.varint(turnBytes.length);
  o.raw(turnBytes);
  o.varint(act.boundaries.length);
  for (const b of act.boundaries) {
    o.varint(b.tick);
    for (const s of SECTIONS) o.u32(b.sum[s]);
    o.u32(b.sum.all);
    for (const k of SEEN) o.zigzag(Math.round(b.seen[k]));
  }
  o.text(JSON.stringify(act.tail));
}

function readAct(r: Reader): PriorAct {
  const ticks = r.varint();
  const length = r.varint();
  if (length > r.left) throw new Error('the log ends early');
  const turns = readTurns(r.buf.subarray(r.at, r.at + length), ticks);
  r.at += length;
  const boundaries: Boundary[] = [];
  for (let n = r.varint(), i = 0; i < n; i++) {
    const tick = r.varint();
    const sum = {} as Checksum;
    for (const s of SECTIONS) sum[s] = r.u32();
    sum.all = r.u32();
    const seen = {} as Seen;
    for (const k of SEEN) seen[k] = r.zigzag();
    boundaries.push({ tick, sum, seen });
  }
  const tail = JSON.parse(r.text()) as Command[];
  return { turns, boundaries, tail };
}

/** A log as bytes: "D2SL", its version, the header, the act (turns, boundaries, tail), and the run's acts before it. */
export function encodeLog(log: ActLog): Uint8Array {
  const o = new Bytes();
  for (const b of MAGIC) o.byte(b);
  o.byte(LOG_VERSION);
  o.text(JSON.stringify(log.header));
  writeAct(o, log);
  o.varint(log.prior.length);
  for (const act of log.prior) writeAct(o, act);
  return o.done();
}

export function decodeLog(bytes: Uint8Array): ActLog {
  const r = new Reader(bytes);
  for (const b of MAGIC) if (r.byte() !== b) throw new Error('not an input log');
  const version = r.byte();
  if (version !== LOG_VERSION) throw new Error(`an input log of version ${version}, this build reads ${LOG_VERSION}`);
  const header = JSON.parse(r.text()) as ActHeader;
  const act = readAct(r);
  const prior: PriorAct[] = [];
  for (let n = r.varint(), i = 0; i < n; i++) prior.push(readAct(r));
  if (r.left) throw new Error('bytes past the log');
  return { header, ...act, prior };
}

/** The bytes a log's turns take, the header and boundaries apart: what its size a minute is measured by. */
export function turnBytes(log: ActLog) {
  const w = new TurnWriter();
  for (const t of log.turns) w.write(t.intent, t.commands);
  return w.bytes().length;
}

/** The first boundary where two runs of an act part: its tick, the sections that parted and both sides' numbers. */
export function firstParted(logged: readonly Boundary[], played: readonly Boundary[]) {
  for (const b of logged) {
    const p = played.find((x) => x.tick === b.tick);
    if (!p) return { tick: b.tick, sections: ['missing'] as string[], logged: b.seen, played: null };
    const sections = SECTIONS.filter((s) => b.sum[s] !== p.sum[s]);
    if (sections.length || b.sum.all !== p.sum.all) return { tick: b.tick, sections: sections as string[], logged: b.seen, played: p.seen };
  }
  return null;
}
