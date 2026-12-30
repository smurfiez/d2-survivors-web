// An act's input log (HOR-7086, src/game/inputLog.ts): its bytes read back as written, the intent's whole units, the
// first boundary where two runs part, commands' items by reference, and the game data's hash.
import { describe, expect, it } from 'vitest';
import { decodeArgs, describeCommand, encodeArgs, type Command, type ItemIndex } from '../src/game/commands.ts';
import { fnv1a64, hashTexts } from '../src/game/dataHash.ts';
import { ActRecorder, BATCH_TICKS, decodeLog, encodeLog, firstParted, MOVE_UNIT, POINT_UNIT, quantizeIntent, readTurns, TurnWriter, turnBytes, type ActHeader, type ActLog, type Boundary, type LoggedTurn, type Seen } from '../src/game/inputLog.ts';
import type { Checksum } from '../src/game/checksum.ts';
import type { Intent } from '../src/game/intent.ts';

/** mulberry32, for the tests' own turns. */
function numbers(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const header: ActHeader = { version: 4, build: 'test', data: '0123456789abcdef', runSeed: 7, act: 0, stream: 5, seed: 99, start: { kind: 'run', query: '?class=sorceress', save: '{}', key: 'd2-survivors/save/v1' }, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true };
const seen: Seen = { kills: 3, level: 2, xp: 10, gold: 5, life: 80, x: -12, y: 40, enemies: 9, pickups: 1, missiles: 2 };
const sum = (n: number): Checksum => ({ clock: n, heroes: n + 1, build: n + 7, allies: n + 8, systems: n + 9, monsters: n + 2, missiles: n + 3, floor: n + 4, field: n + 5, all: n + 6 });

/** A run of turns as play makes them: a bot's move changing every tick, clicks and holds now and then, a view's change, cards. */
function playTurns(count: number, seed = 1): LoggedTurn[] {
  const next = numbers(seed);
  const turns: LoggedTurn[] = [];
  let held = false;
  let angle = 0;
  for (let i = 0; i < count; i++) {
    angle += (next() - 0.5) * 0.3;
    const still = next() < 0.3;
    const intent: Intent = { move: still ? { x: 0, y: 0 } : { x: Math.cos(angle), y: Math.sin(angle) } };
    if (next() < 0.02) held = !held;
    if (next() < 0.01) intent.press = { x: (next() - 0.5) * 4000, y: (next() - 0.5) * 4000 };
    if (held) intent.hold = { x: 100 + i * 0.37, y: -50 - i * 0.11 };
    if (intent.press && next() < 0.5) intent.touch = true;
    if (i % 400 < 30) intent.loot = true;
    if (i === 77) intent.view = { halfW: 300, halfH: 650 };
    const commands: Command[] = [];
    if (next() < 0.01) commands.push({ screen: 'levelUp', call: 'pick', args: [Math.floor(next() * 3)] });
    if (next() < 0.005) commands.push({ game: 'drink', args: [2] });
    turns.push(commands.length ? { intent: quantizeIntent(intent), commands } : { intent: quantizeIntent(intent) });
  }
  // A long stretch of nothing new: one byte each 128 ticks.
  for (let i = 0; i < 1000; i++) turns.push({ intent: { move: { x: 0, y: 0 } } });
  return turns;
}

describe('the turns', () => {
  it('read back as written, every field of every tick', () => {
    const turns = playTurns(3000);
    const writer = new TurnWriter();
    for (const t of turns) writer.write(t.intent, t.commands);
    expect(readTurns(writer.bytes(), turns.length)).toEqual(turns);
  });

  it("carry what each press landed on (HOR-7757), every kind, and read a log from before it as it was", () => {
    const hits = [{ none: true }, { item: 0 }, { item: 4711 }, { shrine: 3 }, { gibbet: true }, { portal: 1 }] as const;
    const turns: LoggedTurn[] = hits.map((hit, i) => ({ intent: { move: { x: 0, y: 0 }, press: { x: i * 8, y: 1 - i }, hit, ...(i === 2 && { touch: true as const, view: { halfW: 400, halfH: 300 } }) } }));
    turns.splice(3, 0, { intent: { move: { x: 0, y: 0 }, press: { x: 1, y: 1 } } }, { intent: { move: { x: 0, y: 0 } } });
    const writer = new TurnWriter();
    for (const t of turns) writer.write(t.intent, t.commands);
    expect(readTurns(writer.bytes(), turns.length)).toEqual(turns);
    // A hit without a press (none comes) isn't written; quantizeIntent keeps a press's.
    expect(quantizeIntent({ move: { x: 0, y: 0 }, hit: { item: 2 } })).toEqual({ move: { x: 0, y: 0 } });
    expect(quantizeIntent({ move: { x: 0, y: 0 }, press: { x: 1.01, y: 2 }, hit: { portal: 0 } }).hit).toEqual({ portal: 0 });
  });

  it('take a byte for 128 ticks of nothing new', () => {
    const writer = new TurnWriter();
    for (let i = 0; i < 128 * 10; i++) writer.write({ move: { x: 0, y: 0 } });
    expect(writer.bytes().length).toBe(10);
  });

  it('refuse bytes that run short or past the ticks', () => {
    const writer = new TurnWriter();
    for (const t of playTurns(200)) writer.write(t.intent, t.commands);
    const bytes = writer.bytes();
    expect(() => readTurns(bytes, 2000)).toThrow();
    expect(() => readTurns(bytes, 10)).toThrow();
  });
});

describe('quantizeIntent', () => {
  it('keeps whole units: a move in 1/16384ths, a point in 1/8ths, and changes nothing a second time', () => {
    const q = quantizeIntent({ move: { x: Math.SQRT1_2, y: -Math.SQRT1_2 }, press: { x: 10.0625, y: -3.3 }, hold: { x: 1e5 + 0.01, y: 0 }, touch: true });
    expect(q.move.x * MOVE_UNIT).toBe(Math.round(q.move.x * MOVE_UNIT));
    expect(q.press!.y * POINT_UNIT).toBe(Math.round(q.press!.y * POINT_UNIT));
    expect(q.touch).toBe(true);
    expect(quantizeIntent(q)).toEqual(q);
    expect(Math.abs(q.move.x - Math.SQRT1_2)).toBeLessThan(1 / MOVE_UNIT);
  });

  it('holds a move within a side of 1 and the unit circle, on the grid a log keeps', () => {
    const long = quantizeIntent({ move: { x: 3, y: -2 } }).move;
    expect(long).toEqual({ x: 0.83203125, y: -0.5546875 });
    expect(Math.hypot(long.x, long.y)).toBeLessThanOrEqual(1);
    // Rounding a full-length move to the grid can sit just past a unit (15163/16384, -6208/16384 is 1.000038): it steps
    // back onto the circle, so Game.update's clamp moves no quantized move (the live run plays the log's value exactly).
    const full = quantizeIntent({ move: { x: -15163 / 16384, y: -6208 / 16384 } }).move;
    expect(Math.hypot(full.x, full.y)).toBeLessThanOrEqual(1);
    expect(full.x * 16384).toBe(Math.round(full.x * 16384));
    expect(full.y * 16384).toBe(Math.round(full.y * 16384));
    expect(quantizeIntent({ move: full }).move).toEqual(full);
  });
});

describe('a log', () => {
  const log = (): ActLog => {
    const boundaries: Boundary[] = [0, BATCH_TICKS, 2 * BATCH_TICKS].map((tick, i) => ({ tick, sum: sum(0xfffff000 + 1000 * i), seen: { ...seen, x: -12.4 + i, life: 79.6 } }));
    return { header, turns: playTurns(2 * BATCH_TICKS - 1000), boundaries, tail: [{ screen: 'town', call: 'leave', args: [] }], prior: [{ turns: playTurns(300, 2), boundaries: boundaries.slice(0, 1), tail: [{ game: 'portal', args: [true] }] }] };
  };

  it('reads back from its bytes: header, turns, checksums, plain numbers rounded, and the tail', () => {
    const original = log();
    const back = decodeLog(encodeLog(original));
    expect(back.header).toEqual(original.header);
    expect(back.turns).toEqual(original.turns);
    expect(back.tail).toEqual(original.tail);
    // The run's acts before it, which its replay plays through first (ActLog.prior).
    expect(back.prior.map((a) => [a.turns, a.tail, a.boundaries.map((b) => b.sum)])).toEqual(original.prior.map((a) => [a.turns, a.tail, a.boundaries.map((b) => b.sum)]));
    expect(back.boundaries.map((b) => b.sum)).toEqual(original.boundaries.map((b) => b.sum));
    expect(back.boundaries[1].seen).toMatchObject({ x: -11, life: 80, kills: 3 });
  });

  it('is refused when it is not a log, of another version, or cut short', () => {
    const bytes = encodeLog(log());
    expect(() => decodeLog(bytes.slice(1))).toThrow(/not an input log/);
    const other = bytes.slice();
    other[4] = 99;
    expect(() => decodeLog(other)).toThrow(/version 99/);
    expect(() => decodeLog(bytes.slice(0, bytes.length - 20))).toThrow();
  });

  it('measures its turns apart from its header', () => {
    const l = log();
    expect(turnBytes(l)).toBeLessThan(encodeLog(l).length);
  });
});

describe('ActRecorder', () => {
  it('writes the start, a checksum every batch and the end, and the commands with the tick they come before', () => {
    const recorder = new ActRecorder(header);
    let n = 0;
    const take = () => sum(n++);
    const look = () => seen;
    recorder.command({ screen: 'levelUp', call: 'pick', args: [1] });
    for (let i = 0; i < BATCH_TICKS + 10; i++) {
      recorder.turn({ move: { x: 0, y: 0 } }, take, look);
      recorder.stepped(take, look);
      if (i === 5) recorder.command({ game: 'drink', args: [0] });
    }
    recorder.command({ game: 'portal', args: [true] });
    const done = recorder.finish(take, look);
    expect(done.boundaries.map((b) => b.tick)).toEqual([0, BATCH_TICKS, BATCH_TICKS + 10]);
    expect(done.turns[0].commands).toEqual([{ screen: 'levelUp', call: 'pick', args: [1] }]);
    expect(done.turns[6].commands).toEqual([{ game: 'drink', args: [0] }]);
    expect(done.tail).toEqual([{ game: 'portal', args: [true] }]);
    expect(decodeLog(encodeLog(done)).turns).toEqual(done.turns);
  });
});

describe('firstParted', () => {
  const b = (tick: number, n: number): Boundary => ({ tick, sum: sum(n), seen });
  it('names the first boundary and the sections that part', () => {
    const logged = [b(0, 1), b(900, 2), b(1800, 3)];
    expect(firstParted(logged, [b(0, 1), b(900, 2), b(1800, 3)])).toBeNull();
    const played = [b(0, 1), { ...b(900, 2), sum: { ...sum(2), monsters: 0, all: 1 } }, b(1800, 4)];
    expect(firstParted(logged, played)).toMatchObject({ tick: 900, sections: ['monsters'] });
    expect(firstParted(logged, [b(0, 1)])).toMatchObject({ tick: 900, sections: ['missing'] });
  });
});

describe('commands', () => {
  const sword = { id: 'save-1', name: 'Short Sword', base: 'ssd', rarity: 'normal' } as never;
  const charm = { id: 'save-2', name: 'Small Charm', base: 'cm1', rarity: 'magic' } as never;
  const index: ItemIndex = {
    refOf: (item) => (item === sword ? { $r: 4 } : item === charm ? { $s: 'save-2' } : null),
    find: (ref) => ('$r' in ref ? (ref.$r === 4 ? sword : null) : ref.$s === 'save-2' ? charm : null),
  };

  it('name items by run id or save id, and keep Infinity and undefined in their places', () => {
    const args = [sword, { grid: 'inventory', x: 2, y: 3 }, Infinity, undefined, [charm]];
    const encoded = encodeArgs(args, index);
    expect(JSON.parse(JSON.stringify(encoded))).toEqual([{ $r: 4 }, { grid: 'inventory', x: 2, y: 3 }, { $n: 'Infinity' }, { $u: 1 }, [{ $s: 'save-2' }]]);
    expect(decodeArgs(JSON.parse(JSON.stringify(encoded)), index)).toEqual(args);
    expect(describeCommand({ screen: 'gear', call: 'equip', args: encoded })).toMatch(/^gear\.equip\(\{"\$r":4\}/);
  });

  it('refuse an item the run cannot name again', () => {
    expect(() => encodeArgs([{ id: '', name: 'x', base: 'y', rarity: 'normal' }], index)).toThrow(/can't name again/);
  });
});

describe('the data hash', () => {
  it('is FNV-1a 64', () => {
    expect(fnv1a64('')).toBe('cbf29ce484222325');
    expect(fnv1a64('a')).toBe('af63dc4c8601ec8c');
    expect(fnv1a64('foobar')).toBe('85944171f73967e8');
  });

  it('changes with any file, its name or a missing one', () => {
    const base = hashTexts([['monsters.json', '{"a":1}']]);
    expect(hashTexts([['monsters.json', '{"a":2}']])).not.toBe(base);
    expect(hashTexts([['items.json', '{"a":1}']])).not.toBe(base);
    expect(hashTexts([['monsters.json', null]])).not.toBe(base);
    expect(hashTexts([['monsters.json', '{"a":1}']])).toBe(base);
  });
});
