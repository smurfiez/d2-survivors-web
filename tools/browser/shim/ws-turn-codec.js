// Turn-log binary codec (TurnWriter/readTurns), ported from d2-replay src/sim/turnCodec.ts so the
// browser shim can split an older client's HTTP batches into <=300-tick WS epochs without loading TS.
export const MOVE_UNIT = 16384;
export const POINT_UNIT = 8;
const MOVE = 1, PRESS = 2, HOLD_TOGGLE = 4, HOLD_AT = 8, COMMANDS = 16, EXTRA = 32, RUN = 0x80;
const VIEW = 1, TOUCH = 2, LOOT_TOGGLE = 4, HIT = 8;
const HIT_KINDS = ['none', 'item', 'shrine', 'gibbet', 'portal'];

class Bytes {
  constructor() { this.buf = new Uint8Array(1024); this.length = 0; }
  room(n) {
    if (this.length + n <= this.buf.length) return;
    const next = new Uint8Array(Math.max(this.buf.length * 2, this.length + n));
    next.set(this.buf.subarray(0, this.length));
    this.buf = next;
  }
  byte(b) { this.room(1); this.buf[this.length++] = b; }
  varint(n) {
    if (!Number.isSafeInteger(n) || n < 0) throw new Error(`varint out of range: ${n}`);
    while (n >= 0x80) { this.byte((n % 0x80) | 0x80); n = Math.floor(n / 0x80); }
    this.byte(n);
  }
  zigzag(n) { this.varint(n < 0 ? -2 * n - 1 : 2 * n); }
  f64(v) { this.room(8); new DataView(this.buf.buffer, this.buf.byteOffset + this.length, 8).setFloat64(0, v); this.length += 8; }
  raw(b) { this.room(b.length); this.buf.set(b, this.length); this.length += b.length; }
  text(s) { const b = new TextEncoder().encode(s); this.varint(b.length); this.raw(b); }
  done() { return this.buf.slice(0, this.length); }
}

class Reader {
  constructor(buf) { this.buf = buf; this.at = 0; }
  get left() { return this.buf.length - this.at; }
  byte() { if (this.at >= this.buf.length) throw new Error('the log ends early'); return this.buf[this.at++]; }
  varint() {
    let n = 0, scale = 1;
    for (;;) {
      const b = this.byte();
      n += (b & 0x7f) * scale;
      if (b < 0x80) return n;
      scale *= 0x80;
      if (scale > 2 ** 56) throw new Error('a varint runs on');
    }
  }
  zigzag() { const n = this.varint(); return n % 2 ? -(n + 1) / 2 : n / 2; }
  f64() { const v = new DataView(this.buf.buffer, this.buf.byteOffset + this.at, 8).getFloat64(0); this.at += 8; return v; }
  text() {
    const n = this.varint();
    if (n > this.left) throw new Error('the log ends early');
    const s = new TextDecoder().decode(this.buf.subarray(this.at, this.at + n));
    this.at += n;
    return s;
  }
}

const freshState = () => ({ mx: 0, my: 0, held: false, loot: false, px: 0, py: 0 });

export class TurnWriter {
  constructor() { this.out = new Bytes(); this.state = freshState(); this.idle = 0; this.count = 0; }
  write(intent, commands = []) {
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
    const press = intent.press && { x: Math.round(intent.press.x * POINT_UNIT), y: Math.round(intent.press.y * POINT_UNIT) };
    const hold = intent.hold && { x: Math.round(intent.hold.x * POINT_UNIT), y: Math.round(intent.hold.y * POINT_UNIT) };
    const anchor = press ?? { x: s.px, y: s.py };
    if (hold && (hold.x !== anchor.x || hold.y !== anchor.y)) flags |= HOLD_AT;
    if (!flags) { this.idle++; return; }
    this.flushIdle();
    const o = this.out;
    o.byte(flags);
    if (extra) o.byte(extra);
    s.loot = !!intent.loot;
    if (flags & MOVE) { o.zigzag(mx - s.mx); o.zigzag(my - s.my); s.mx = mx; s.my = my; }
    if (press) { o.zigzag(press.x - s.px); o.zigzag(press.y - s.py); s.px = press.x; s.py = press.y; }
    s.held = !!hold;
    if (hold && flags & HOLD_AT) { o.zigzag(hold.x - s.px); o.zigzag(hold.y - s.py); s.px = hold.x; s.py = hold.y; }
    if (intent.view) { o.f64(intent.view.halfW); o.f64(intent.view.halfH); }
    if (extra & HIT) {
      const kind = HIT_KINDS.findIndex((k) => k in intent.hit);
      o.varint(kind);
      const n = 'item' in intent.hit ? intent.hit.item : 'shrine' in intent.hit ? intent.hit.shrine : 'portal' in intent.hit ? intent.hit.portal : null;
      if (n !== null) o.varint(n);
    }
    if (commands.length) { o.varint(commands.length); for (const c of commands) o.text(JSON.stringify(c)); }
  }
  flushIdle() {
    while (this.idle > 0) {
      const n = Math.min(this.idle, 128);
      this.out.byte(RUN | (n - 1));
      this.idle -= n;
    }
  }
  bytes() { this.flushIdle(); return this.out.done(); }
}

export function readTurns(bytes, count) {
  const r = new Reader(bytes);
  const s = freshState();
  const turns = [];
  const unit = (n) => n / POINT_UNIT;
  const current = (press, extra, commands) => {
    const intent = { move: { x: s.mx / MOVE_UNIT, y: s.my / MOVE_UNIT } };
    if (press) intent.press = press;
    if (s.held) intent.hold = { x: unit(s.px), y: unit(s.py) };
    if (s.loot) intent.loot = true;
    if (extra && Object.keys(extra).length) Object.assign(intent, extra);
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
    if (flags & MOVE) { s.mx += r.zigzag(); s.my += r.zigzag(); }
    let press;
    if (flags & PRESS) { s.px += r.zigzag(); s.py += r.zigzag(); press = { x: unit(s.px), y: unit(s.py) }; }
    if (flags & HOLD_TOGGLE) s.held = !s.held;
    if (flags & HOLD_AT) {
      if (!s.held) throw new Error('a hold moved with no button held');
      s.px += r.zigzag(); s.py += r.zigzag();
    }
    const extra = {};
    if (more & TOUCH) extra.touch = true;
    if (more & VIEW) extra.view = { halfW: r.f64(), halfH: r.f64() };
    if (more & HIT) {
      const kind = HIT_KINDS[r.varint()];
      if (!kind) throw new Error('a press landed on something no log names');
      extra.hit = kind === 'none' ? { none: true } : kind === 'gibbet' ? { gibbet: true } : kind === 'item' ? { item: r.varint() } : kind === 'shrine' ? { shrine: r.varint() } : { portal: r.varint() };
    }
    let commands;
    if (flags & COMMANDS) { const n = r.varint(); commands = []; for (let i = 0; i < n; i++) commands.push(JSON.parse(r.text())); }
    turns.push(current(press, extra, commands));
  }
  if (turns.length > count || r.left) throw new Error(`the turns don't add up to the log's ${count} ticks`);
  return turns;
}
