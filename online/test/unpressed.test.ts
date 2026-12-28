// HOR-8849: save actions an outside script took, noticed as batches arrive. The page counts each save action it takes
// mid-run outside every game door (HOR-9108, pageSession.ts noteUnpressed) with its caller frames; a script injected
// into the desktop app (seen live) shows frames placed in no chunk of ours. The server notes
// such a run on its row, in the moderation log (one `unpressed` line a run, actor `server`) and in its facts' integrity
// note, for `online-mod unpressed` and `online-mod integrity`; our own frames stay quiet; nothing hides, holds or refuses.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { frameSource, integrityWithSigns, integrityWithUnpressed, mergeKept, mergeRunning, outsideOf, readUnpressed, runningPageName, scanArchive, scanArchiveRunning, unpressedOfLog, unpressedPageName, unpressedReason } from '../src/unpressed.ts';
import { pressesRunning } from '../src/turnStats.ts';
import { quickScreens } from '../src/unpressed.ts';
import { chunkKey, chunkPlace, editedFrame, forgetShapes, readShape, shapeOf, shapesFor } from '../src/shippedChunks.ts';
import { Replays } from '../src/replays.ts';
import { fakeBucket, fakeQueue, fakeTables, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Run {
  ticket: Record<string, any>;
  sum: () => number;
  diag: () => unknown;
  turn(intent: unknown, commands?: unknown[]): void;
  actHeader(header: unknown): void;
  stop(kind: 'pause' | 'load' | 'pick' | null): void;
  send(): Promise<void>;
  finish(end: string): Promise<void>;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts', page: '../../src/game/online/pageSession.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => unknown };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: { call(method: string, path: string, body?: unknown): Promise<Answer> }) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: {
    new (ticket: unknown, client: unknown, sync: unknown, hooks: unknown, clock?: () => number): Run;
    ticket(client: unknown, sync: unknown, ask: Record<string, unknown>): Promise<Record<string, any>>;
  };
};
const { stackFrames } = (await import(paths.page)) as { stackFrames: (stack: string | undefined) => string[] };

const ADMIN = 'an-admin-key-for-the-unpressed-test-0123456';
const STILL = { move: { x: 0, y: 0 } };

// What live's run logs held (read-only): one player's one-line script calling Game.act, its craft through our
// private craftAct, another's multi-line script with its own `move`, and a third's.
const SCRIPT_SELL = ['<anonymous>:1:36', '<anonymous>:1:250'];
const SCRIPT_CRAFT = ['e.craftAct (Game-CI8Pmyl-.js:229:306258)', '<anonymous>:1:113', '<anonymous>:1:192'];
const SCRIPT_MOVE = ['move (<anonymous>:9:30)', '<anonymous>:10:49', '<anonymous>:32:26'];
const SCRIPT_THIRD = ['<anonymous>:8:17', '<anonymous>:11:49'];
// Our own code's, as a release's chunk and the dev page's sources name it, through the engine's built-ins.
const OURS = ['e.sellAll (Game-CI8Pmyl-.js:229:301122)', 'Array.forEach (<anonymous>)', 'e.onSellAll (Game-CI8Pmyl-.js:229:300877)', 'HTMLCanvasElement.<anonymous> (index-B3xq9_aZ.js:1:4410)', 'new Promise (<anonymous>)'];
const OURS_DEV = ['Game.sellAll (Game.ts:12001:9)', 'async Promise.all (index 0)', 'craftAct (Game.ts?t=1733750000000:4410:7)', 'Generator.next (<anonymous>)'];

// HOR-9710: a run on 20261219.1 whose edited Game chunk kept its name, and that chunk's shape as it
// shipped (built again from build/20261219.1: the same name, so the same content).
const EDITED = ['g.act (Game-DFolb0HZ.js:299:56)', 'equip (Game-DFolb0HZ.js:244:36)', 'addedTick (Game-DFolb0HZ.js:249:1384)', 'Game-DFolb0HZ.js:251:246'];
const SHAPE_TEXT = readFileSync(join(import.meta.dirname, 'shippedChunk.json'), 'utf8');
const SHAPE = readShape(SHAPE_TEXT)!;
const SHIPPED = new Map([['Game-DFolb0HZ.js', SHAPE]]);
const ACT = SHAPE.acts![0];

/** A stack's frames down to this file's own (the test runner's below it stand where a page's own chunks would). */
const ownPart = (frames: string[]) => frames.slice(0, frames.findLastIndex((f) => f.includes('unpressed.test.ts')) + 1);

describe('which caller frames name no chunk of ours (HOR-8849)', () => {
  it("live's injected scripts are outside; our chunks, sources and the engine's built-ins are not", () => {
    for (const f of [...SCRIPT_SELL, ...SCRIPT_MOVE, ...SCRIPT_THIRD, '<anonymous>:1:113']) expect(frameSource(f), f).toBe('outside');
    expect(frameSource(SCRIPT_CRAFT[0])).toBe('ours');
    for (const f of [...OURS, ...OURS_DEV]) expect(frameSource(f), f).not.toBe('outside');
    // Other places in no file of ours: Chrome's console, an empty place, an eval, Firefox's and Safari's shapes, a file not ours.
    for (const f of ['VM123:1:5', '', 'eval (eval at run (Game-CI8Pmyl-.js:1:2), <anonymous>:3:8)', 'go@debugger eval code:1:5', 'go@Game-CI8Pmyl-.js line 2 > eval:1:1', 'inject.js:4:2', 'userscript.html?name=x:9:1']) expect(frameSource(f), f).toBe('outside');
    expect(frameSource('sell@Game-CI8Pmyl-.js:229:1')).toBe('ours');
    expect(frameSource('forEach@[native code]')).toBe('native');
    // Cut short at the page's 120 characters: outside only where what's left of its place says so.
    expect(frameSource(`${'x'.repeat(100)} (Game-CI8P`)).not.toBe('outside');
    expect(frameSource(`${'x'.repeat(100)} (<anonym`)).toBe('native');
    expect(frameSource(`${'x'.repeat(100)} (<anonymous>:1`)).toBe('outside');
    expect(frameSource(`eval (eval at <anonymous> (${'x'.repeat(100)}`)).toBe('outside');
  });

  it("a real stack of our own code through the engine's built-ins shows `<anonymous>` frames, and stays quiet", async () => {
    // As Game.ts act keeps them: stackFrames of an Error made where the save action is taken. Up to this file's own
    // frame: below it are the test runner's, where a page has its own chunks.
    let viaForEach: string[] = [];
    [1].forEach(() => (viaForEach = ownPart(stackFrames(new Error().stack))));
    const viaPromise = await new Promise<string[]>((done) => done(ownPart(stackFrames(new Error().stack))));
    expect(viaForEach.some((f) => f.includes('<anonymous>'))).toBe(true);
    expect(viaPromise.some((f) => f.includes('<anonymous>'))).toBe(true);
    expect(outsideOf({ kinds: { sell: 2 }, first: [viaForEach, viaPromise] })).toBeNull();
  });

  it('a real stack through code made from text (no chunk of ours) is outside', () => {
    const fromText = new Function('take', 'return take()') as (take: () => string[]) => string[];
    const frames = ownPart(fromText(() => stackFrames(new Error().stack)));
    expect(frames.some((f) => frameSource(f) === 'outside')).toBe(true);
    expect(outsideOf({ kinds: { equip: 1 }, first: [frames] })).toEqual({ kinds: { equip: 1 }, first: [frames] });
  });

  it("a record is noted where any action's frames hold an outside one, and only those frame lists are kept", () => {
    expect(outsideOf({ kinds: { sell: 9 }, first: [SCRIPT_SELL] })).toEqual({ kinds: { sell: 9 }, first: [SCRIPT_SELL] });
    expect(outsideOf({ kinds: { craftStep: 1, sell: 1 }, first: [OURS, SCRIPT_CRAFT] })).toEqual({ kinds: { craftStep: 1, sell: 1 }, first: [SCRIPT_CRAFT] });
    expect(outsideOf({ kinds: { sell: 3 }, first: [OURS, OURS_DEV] })).toBeNull();
    // No frames at all (the page drops them where its log is full): nothing to tell it by.
    expect(outsideOf({ kinds: { sell: 3 }, first: [] })).toBeNull();
    expect(outsideOf(null)).toBeNull();
  });

  it("the page's record is read bounded, and what isn't one is none", () => {
    for (const bad of [undefined, null, 'sell', [1], { kinds: 'sell' }, { kinds: [] }, { kinds: { sell: 0, equip: -1, x: 1.5, y: 'two' }, first: 'no' }]) expect(readUnpressed(bad)).toBeNull();
    const read = readUnpressed({ kinds: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}${'x'.repeat(40)}`, 2e9])), first: [...Array(9)].map(() => [...Array(9)].map(() => 'y'.repeat(300))) })!;
    expect(Object.keys(read.kinds)).toHaveLength(16);
    expect(Object.values(read.kinds).every((n) => n === 1_000_000)).toBe(true);
    expect(Object.keys(read.kinds).every((k) => k.length <= 32)).toBe(true);
    expect(read.first).toHaveLength(4);
    expect(read.first.every((f) => f.length === 6 && f.every((x) => x.length === 160))).toBe(true);
    expect(unpressedOfLog('{"diag":{"unpressed":')).toBeNull();
    expect(unpressedOfLog(JSON.stringify({ header: { act: 0 } }))).toBeNull();
  });

  it("a run keeps each act's latest counts and the first frames; its facts' page name sums the acts", () => {
    let kept = mergeKept(null, 1, { kinds: { sell: 3 }, first: [SCRIPT_SELL] }, 1000);
    kept = mergeKept(kept, 1, { kinds: { sell: 9, equip: 2 }, first: [SCRIPT_SELL] }, 2000);
    kept = mergeKept(kept, 2, { kinds: { sell: 4 }, first: [SCRIPT_THIRD] }, 3000);
    expect(kept).toEqual({ acts: { '1': { sell: 9, equip: 2 }, '2': { sell: 4 } }, first: [SCRIPT_SELL, SCRIPT_THIRD], at: 1000 });
    expect(unpressedPageName(kept)).toBe('unpressed sell×13 equip×2 from <anonymous>:1:36');
    expect(JSON.parse(integrityWithUnpressed('{"asar":"ok","page":[]}', kept)!)).toEqual({ asar: 'ok', page: ['unpressed sell×13 equip×2 from <anonymous>:1:36'] });
    expect(JSON.parse(integrityWithUnpressed(null, kept)!)).toEqual({ asar: 'unknown', page: ['unpressed sell×13 equip×2 from <anonymous>:1:36'] });
    expect(integrityWithUnpressed('{"asar":"ok","page":[]}', null)).toBe('{"asar":"ok","page":[]}');
  });
});

/** Turns as inputLog.ts TurnWriter writes them: per tick its commands (a byte of flags, COMMANDS = 16), or an idle run of ticks. */
function turnsOf(ticks: (unknown[] | number)[]): { bytes: Uint8Array; count: number } {
  const out: number[] = [];
  let count = 0;
  const varint = (n: number) => {
    for (; n >= 0x80; n = Math.floor(n / 0x80)) out.push((n & 0x7f) | 0x80);
    out.push(n);
  };
  for (const t of ticks) {
    if (typeof t === 'number') {
      out.push(0x80 | (t - 1));
      count += t;
      continue;
    }
    out.push(16);
    varint(t.length);
    for (const c of t) {
      const bytes = new TextEncoder().encode(typeof c === 'string' ? c : JSON.stringify(c));
      varint(bytes.length);
      out.push(...bytes);
    }
    count++;
  }
  return { bytes: Uint8Array.from(out), count };
}
const EQUIP = { screen: 'gear', call: 'equip', args: [{ $r: 12 }] };
const SELL = { screen: 'gear', call: 'sell', args: [{ $s: 'kwj9lw00mxb7qseb' }] };
const STOP = { game: 'stop', args: ['pause'] };

describe('gear presses with the world running (HOR-8849, turnStats.ts pressesRunning)', () => {
  it("a press in a turn the run stood at, or that opened the screen, is held; one in neither is the world's running", () => {
    // Honest: the clock's stop before the presses (the character screen, a smith's window), or the screen opened at that tick.
    const honest = turnsOf([30, [STOP, EQUIP, SELL, { screen: 'gear', call: 'close', args: [] }], 12, [{ game: 'character', args: [] }, EQUIP], [{ game: 'interact', args: [] }, SELL], [{ game: 'merc', args: [] }, { screen: 'mercGear', call: 'equip', args: [{ $r: 3 }] }]]);
    expect(pressesRunning(honest.bytes, honest.count)).toBeNull();
    // One script: three equips about every thousand ticks, a sale between, never a screen.
    const west = turnsOf([12, [EQUIP], 12, [EQUIP], 9, [{ game: 'swap', args: [] }, EQUIP], 900, [SELL], [{ game: 'walk', args: [1, 2] }, { screen: 'mercGear', call: 'equip', args: [] }]]);
    expect(pressesRunning(west.bytes, west.count)).toEqual({ count: 5, calls: { equip: 3, sell: 1, 'merc equip': 1 }, first: { tick: 12, call: 'equip' } });
  });

  it('a way out is no press, a command that does not read is passed over, and turns that end early show none', () => {
    const closes = turnsOf([[{ screen: 'gear', call: 'close', args: [] }], [{ screen: 'mercGear', call: 'close', args: [] }]]);
    expect(pressesRunning(closes.bytes, closes.count)).toBeNull();
    const garbled = turnsOf([['{"screen":"gear","call":'], [EQUIP]]);
    expect(pressesRunning(garbled.bytes, garbled.count)).toMatchObject({ count: 1, first: { tick: 1 } });
    const cut = turnsOf([[EQUIP]]);
    expect(pressesRunning(cut.bytes.subarray(0, 6), cut.count)).toBeNull();
  });

  it('gear screens opened for a blink: five held screens or more in a batch, under 250 ms paused each', () => {
    const screens = (n: number) => turnsOf([...Array.from({ length: n }, (_, i): unknown[] | number => (i % 2 ? 40 : [STOP, EQUIP, { screen: 'gear', call: 'close', args: [] }])), [{ game: 'character', args: [] }, SELL]]);
    const six = screens(10);
    expect(quickScreens(six.bytes, six.count, 30)).toEqual({ screens: 6, msEach: 5 });
    // A person's look at her gear: a second or more each, and an Esc menu's pause only adds to it.
    expect(quickScreens(six.bytes, six.count, 6 * 900)).toBeNull();
    expect(quickScreens(six.bytes, six.count, 6 * 249)).toEqual({ screens: 6, msEach: 249 });
    const four = screens(6);
    expect(quickScreens(four.bytes, four.count, 0)).toBeNull();
    // A pause with no press (the Esc menu, a hidden page) holds no screen.
    const pauses = turnsOf(Array.from({ length: 8 }, () => [STOP]));
    expect(quickScreens(pauses.bytes, pauses.count, 0)).toBeNull();
  });

  it("a run counts each batch once, and its facts' page names hold both signs", () => {
    const found = { count: 3, calls: { equip: 3 }, first: { tick: 12, call: 'equip' } };
    let kept = mergeRunning(null, 2, 2, 0, found, 500);
    kept = mergeRunning(kept, 2, 2, 0, found, 600);
    kept = mergeRunning(kept, 3, 2, 89, { count: 1, calls: { sell: 1 }, first: { tick: 4, call: 'sell' } }, 700);
    expect(kept).toEqual({ calls: { equip: 3, sell: 1 }, first: { act: 2, tick: 12, call: 'equip' }, batches: [2, 3], at: 500 });
    expect(runningPageName(kept)).toBe('gear pressed running equip×3 sell×1');
    const unpressed = mergeKept(null, 1, { kinds: { sell: 9 }, first: [SCRIPT_SELL] }, 0);
    expect(JSON.parse(integrityWithSigns('{"asar":"ok","page":[]}', unpressed, kept)!).page).toEqual(['unpressed sell×9 from <anonymous>:1:36', 'gear pressed running equip×3 sell×1']);
  });
});

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A signed-in player's page on a server with the admin key, a Softcore run started on it, its diag `unpressed` as given. */
async function aRun(email = 'script@example.com') {
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const server = testServer({ ADMIN_KEY: ADMIN, RUNS: runs, TABLES: fakeTables(['abc123']), REPLAYS: fakeQueue() as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'none', REPLAY_BACKGROUND: '1' });
  const { body } = await signIn(server, email, { session: 'bearer' });
  const token = body.session.token!;
  const client = new OnlineClient({
    async call(method, path, sent) {
      const answer = await server.call(method, path, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' }, ...(sent !== undefined && { body: sent }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const loaded = await client.load('softcore');
  const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(client, sync, { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, start: { kind: 'run' } });
  // The page's act diag, as Game.ts sets it (pageSession.ts actDiag), its `unpressed` the test's.
  let unpressed: unknown = null;
  run.diag = () => ({ ticks: 0, timed: true, flip: null, catchUp: 0, gear: [1, 0, 0], cls: [1, 0, 0], up: 60, runs: 1, ...(unpressed ? { unpressed } : {}) });
  const says = (u: unknown) => (unpressed = u);
  const play = async (ticks: number) => {
    for (let i = 0; i < ticks; i++) run.turn(STILL);
    server.advance((ticks / 30) * 1000);
    await run.send();
  };
  const object = () => [...server.accounts.objects.values()].find((o) => o.storage.db.prepare("SELECT name FROM sqlite_master WHERE name = 'runs'").get())!;
  const row = () => object().storage.db.prepare('SELECT * FROM runs WHERE id = ?').get(run.ticket.run) as Record<string, any>;
  const lines = () => server.db.prepare("SELECT actor, action, account, mode, run, reason FROM moderation WHERE action = 'unpressed'").all() as Record<string, any>[];
  const admin = async (path: string) => (await (await server.call('GET', `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` } })).json()) as Record<string, any>;
  const account = () => server.db.prepare('SELECT id, state FROM accounts').get() as { id: string; state: string };
  const signs = () => server.db.prepare("SELECT actor, action, account, mode, run, reason FROM moderation WHERE action = 'pressed-running'").all() as Record<string, any>[];
  /** Turns with commands at some of them, as Game.ts logs them (`commands[i]`: the commands of the i-th tick, if any), and the batch sent. */
  const press = async (ticks: number, commands: Record<number, unknown[]>) => {
    for (let i = 0; i < ticks; i++) run.turn(STILL, commands[i]);
    server.advance((ticks / 30) * 1000);
    await run.send();
  };
  const object2 = object;
  return { server, runs, run, says, play, row, lines, admin, account, signs, press, object: object2 };
}

describe('an edited copy of our own chunk (HOR-9710)', () => {
  beforeEach(() => forgetShapes());
  const record = (first: string[][]) => ({ kinds: { equip: 45 }, first });

  it("an edited chunk's record is noted against the shipped file, and named; with no shape kept it's taken by its name", () => {
    const found = outsideOf(record([EDITED]), SHIPPED)!;
    expect(found).toEqual({ kinds: { equip: 45 }, first: [EDITED], edited: EDITED[0] });
    expect(unpressedReason(1, found)).toContain('edited chunk, g.act (Game-DFolb0HZ.js:299:56)');
    expect(unpressedPageName(mergeKept(null, 1, found, 0))).toBe('unpressed equip×45 from an edited chunk, g.act (Game-DFolb0HZ.js:299:56)');
    expect(outsideOf(record([EDITED]))).toBeNull();
    // A later batch without the frame keeps it.
    expect(mergeKept(mergeKept(null, 1, found, 0), 2, record([SCRIPT_SELL]), 1).edited).toBe(EDITED[0]);
  });

  it("an honest record is quiet: act's caller at one of the shipped file's calls, whatever is under it", () => {
    const honest = [
      [`e.wearSet (Game-DFolb0HZ.js:${ACT})`, 'async e.later (Game-DFolb0HZ.js:231:39000)'],
      // An arrow with no name, called back by a built-in after a promise.
      [`Game-DFolb0HZ.js:${ACT}`, 'new Promise (<anonymous>)', 'e.go (Game-DFolb0HZ.js:229:12)'],
      ['Array.forEach (<anonymous>)', 'e.go (Game-DFolb0HZ.js:229:12)'],
      // Safari's and Firefox's columns are their own; only the file's bounds hold.
      ['equip@Game-DFolb0HZ.js:229:12', '@Game-DFolb0HZ.js:231:39000'],
      // Cut short at the page's 120 characters, digits of its place perhaps lost.
      [`${'x'.repeat(96)} (Game-DFolb0HZ.js:9:1`.slice(0, 120)],
    ];
    for (const frames of honest) expect(outsideOf(record([frames]), SHIPPED), frames.join(' <- ')).toBeNull();
  });

  it('an edit is seen past a line\'s end, past the last line, and where act is called from a place that calls none', () => {
    expect(editedFrame([`e.a (Game-DFolb0HZ.js:${ACT})`, 'swap (Game-DFolb0HZ.js:230:400)'], SHIPPED)).toBe('swap (Game-DFolb0HZ.js:230:400)');
    expect(editedFrame(['swap@Game-DFolb0HZ.js:232:1'], SHIPPED)).toBe('swap@Game-DFolb0HZ.js:232:1');
    // Code put in earlier on the line moves the caller: one column is enough.
    const [line, column] = ACT.split(':').map(Number);
    expect(editedFrame([`e.a (Game-DFolb0HZ.js:${line}:${column + 1})`], SHIPPED)).not.toBeNull();
  });

  it("the shape is where the engine itself places frames, a line ended by U+2028 included", () => {
    const source = [
      'const online = { sync: { act() {} } };',
      "const text = '\u2028'; class G { act(a) { note(new Error().stack); online.sync.act(a); }",
      '  equip() { return this.act(1); } many() { [1].forEach(() => this.act(2)); } async late() { await null; this.act(3); } }',
      'done = (async () => { const g = new G(); g.equip(); g.many(); await g.late(); })();',
    ].join('\n');
    const stacks: string[] = [];
    const file = 'Game-DFolb0HZ.js';
    const context = { note: (s: string) => stacks.push(s), done: null as Promise<void> | null };
    runInNewContext(source, context, { filename: `app://game/assets/${file}` });
    return context.done!.then(() => {
      const shapes = new Map([[file, shapeOf(source)]]);
      expect(shapes.get(file)!.lines).toHaveLength(5);
      const lists = stacks.map((s) => stackFrames(s).filter((f) => f.includes(file) || f.includes('<anonymous>')));
      expect(lists).toHaveLength(3);
      for (const frames of lists) {
        expect(chunkPlace(frames[0]), frames[0]).not.toBeNull();
        expect(editedFrame(frames, shapes), frames.join(' <- ')).toBeNull();
      }
      // The same code with a script put in on the callers' line.
      const edited = new Map([[file, shapeOf(source.replace('  equip()', '  swap() {} equip()'))]]);
      expect(lists.every((frames) => editedFrame(frames, edited) === null)).toBe(false);
    });
  });

  it('a shape is read once and kept, a missing or broken one asked for again after five minutes, and a bucket that fails says nothing', async () => {
    const runs = fakeBucket({ [chunkKey('Game-DFolb0HZ.js')]: SHAPE_TEXT, [chunkKey('Game-AAAAAAAA.js')]: '{"lines":[]}' });
    const get = vi.spyOn(runs, 'get');
    const env = { RUNS: runs };
    expect((await shapesFor(env, EDITED, 0)).get('Game-DFolb0HZ.js')).toEqual(SHAPE);
    await shapesFor(env, EDITED, 1e9);
    expect(get).toHaveBeenCalledTimes(1);
    const broken = ['e.a (Game-AAAAAAAA.js:1:1)'];
    expect((await shapesFor(env, broken, 0)).size).toBe(0);
    await shapesFor(env, broken, 60_000);
    expect(get).toHaveBeenCalledTimes(2);
    await shapesFor(env, broken, 300_000);
    expect(get).toHaveBeenCalledTimes(3);
    get.mockRejectedValueOnce(new Error('down'));
    expect((await shapesFor(env, ['e.a (Game-BBBBBBBB.js:1:1)'], 0)).size).toBe(0);
  });

  it('noted as its batch arrives and by the back-scan; the account untouched', async () => {
    const { server, runs, run, says, play, row, lines, account } = await aRun('edited@example.com');
    await runs.put(chunkKey('Game-DFolb0HZ.js'), SHAPE_TEXT);
    says(record([[`e.a (Game-DFolb0HZ.js:${ACT})`]]));
    await play(300);
    expect(lines()).toEqual([]);
    says(record([EDITED]));
    await play(300);
    expect(JSON.parse(row().unpressed)).toMatchObject({ acts: { '1': { equip: 45 } }, first: [EDITED], edited: EDITED[0] });
    expect(lines()).toEqual([expect.objectContaining({ actor: 'server', run: run.ticket.run, reason: expect.stringContaining('edited chunk, g.act') })]);
    await run.finish('quit');
    const facts = server.db.prepare('SELECT integrity FROM run_facts WHERE run = ?').get(run.ticket.run) as { integrity: string };
    expect(JSON.parse(facts.integrity).page).toContain('unpressed equip×45 from an edited chunk, g.act (Game-DFolb0HZ.js:299:56)');
    expect(account().state).toBe('active');
    const archive = { batches: [{ act: 1, log: JSON.stringify({ diag: { unpressed: record([EDITED]) } }) }] };
    expect(scanArchive(archive, 0, SHIPPED)?.edited).toBe(EDITED[0]);
    expect(scanArchive(archive, 0)).toBeNull();
  });
});

describe('batches whose page saved from an outside script (HOR-8849)', () => {
  it('noted as the batch arrives: on the run, one moderation line, its facts, both lists; nothing done to the account', async () => {
    const { server, run, says, play, row, lines, admin, account } = await aRun();
    await play(300);
    expect(row().unpressed).toBeNull();
    // Act I's batch carries the injected script's frames: noted at once, before the run ends.
    says({ kinds: { sell: 3 }, first: [SCRIPT_SELL] });
    await play(300);
    expect(JSON.parse(row().unpressed)).toMatchObject({ acts: { '1': { sell: 3 } }, first: [SCRIPT_SELL] });
    expect(lines()).toEqual([{ actor: 'server', action: 'unpressed', account: account().id, mode: 'softcore', run: run.ticket.run, reason: expect.stringContaining('sell×3') }]);
    expect(lines()[0].reason).toContain('<anonymous>:1:36');
    // `online-mod unpressed`'s read, minutes later.
    const listed = await admin(`/unpressed?since=${server.now - 3_600_000}`);
    expect(listed.accounts).toEqual([expect.objectContaining({ account: account().id, runs: [expect.objectContaining({ run: run.ticket.run, mode: 'softcore' })] })]);
    // More of the act: the run's counts grow, still one line a run.
    says({ kinds: { sell: 9, equip: 2 }, first: [SCRIPT_SELL] });
    await play(300);
    expect(lines()).toHaveLength(1);
    expect(JSON.parse(row().unpressed).acts).toEqual({ '1': { sell: 9, equip: 2 } });
    // The run plays on and ends as ever; its facts carry it for `online-mod integrity`.
    expect(row().state).toBe('open');
    await run.finish('quit');
    const facts = server.db.prepare('SELECT integrity FROM run_facts WHERE run = ?').get(run.ticket.run) as { integrity: string };
    // (The test's page names its own patched built-in, `addEventListener`, beside it.)
    expect(JSON.parse(facts.integrity).page).toContain('unpressed sell×9 equip×2 from <anonymous>:1:36');
    const integrity = await admin('/integrity?days=1');
    expect(integrity.accounts).toEqual([expect.objectContaining({ account: account().id, run: run.ticket.run })]);
    // A note alone: the account is as it was, and the log holds nothing else of it.
    expect(account().state).toBe('active');
    expect(server.db.prepare("SELECT action FROM moderation WHERE action != 'unpressed'").all()).toEqual([]);
  });

  it("a batch whose frames are all ours (built-ins' `<anonymous>` among them) is quiet", async () => {
    const { server, run, says, play, row, lines, admin } = await aRun('honest@example.com');
    says({ kinds: { sell: 4, craftStep: 1 }, first: [OURS, OURS_DEV, ['e.craftAct (Game-CI8Pmyl-.js:229:306258)', 'HTMLCanvasElement.<anonymous> (index-B3xq9_aZ.js:1:4410)']] });
    await play(300);
    await play(300);
    expect(row().unpressed).toBeNull();
    expect(lines()).toEqual([]);
    await run.finish('quit');
    const facts = server.db.prepare('SELECT integrity FROM run_facts WHERE run = ?').get(run.ticket.run) as { integrity: string | null };
    expect(facts.integrity ?? '').not.toContain('unpressed');
    expect((await admin('/unpressed?days=1')).accounts).toEqual([]);
  });

  it('gear pressed with the world running is noted as it arrives: on the run, one line, its facts, the list', async () => {
    const { server, run, press, row, signs, admin, account } = await aRun('west9@example.com');
    await press(300, {});
    // One script: equips with no screen open, the world ticking between them.
    await press(300, { 12: [EQUIP], 25: [EQUIP], 37: [{ game: 'swap', args: [] }, EQUIP] });
    expect(JSON.parse(row().running)).toMatchObject({ calls: { equip: 3 }, first: { act: 1, tick: 312, call: 'equip' } });
    expect(signs()).toEqual([{ actor: 'server', action: 'pressed-running', account: account().id, mode: 'softcore', run: run.ticket.run, reason: expect.stringContaining('equip×3') }]);
    await press(300, { 100: [SELL] });
    expect(signs()).toHaveLength(1);
    expect(JSON.parse(row().running).calls).toEqual({ equip: 3, sell: 1 });
    const listed = await admin(`/unpressed?since=${server.now - 3_600_000}`);
    expect(listed.accounts).toEqual([expect.objectContaining({ account: account().id, runs: [expect.objectContaining({ run: run.ticket.run, action: 'pressed-running' })] })]);
    expect(row().state).toBe('open');
    await run.finish('quit');
    const facts = server.db.prepare('SELECT integrity FROM run_facts WHERE run = ?').get(run.ticket.run) as { integrity: string };
    expect(JSON.parse(facts.integrity).page).toContain('gear pressed running equip×3 sell×1');
    expect(account().state).toBe('active');
  });

  it('gear presses on a screen that held the run are quiet: the clock stood, or the screen opened at that tick', async () => {
    const { server, run, press, row, signs } = await aRun('honest2@example.com');
    run.stop('pause');
    await press(300, { 0: [EQUIP, SELL, { screen: 'gear', call: 'close', args: [] }] });
    run.stop(null);
    await press(300, { 40: [{ game: 'character', args: [] }, EQUIP, { screen: 'gear', call: 'close', args: [] }] });
    expect(row().running).toBeNull();
    expect(signs()).toEqual([]);
    await run.finish('quit');
    const facts = server.db.prepare('SELECT integrity FROM run_facts WHERE run = ?').get(run.ticket.run) as { integrity: string | null };
    expect(facts.integrity ?? '').not.toContain('gear pressed');
  });

  it('gear screens opened for a blink again and again are noted; a person taking a second each is not', async () => {
    const quick = await aRun('blink@example.com');
    const screens = async (each: number) => {
      const commands: Record<number, unknown[]> = {};
      for (let i = 0; i < 6; i++) {
        quick.run.stop('pause');
        quick.server.advance(each);
        quick.run.stop(null);
        quick.run.turn(STILL, [EQUIP]);
        for (let t = 0; t < 40; t++) quick.run.turn(STILL);
      }
      void commands;
      quick.server.advance(8000);
      await quick.run.send();
    };
    await screens(0);
    expect(JSON.parse(quick.row().quick)).toMatchObject({ screens: 6, act: 1 });
    const lines = quick.server.db.prepare("SELECT actor, action, reason FROM moderation WHERE action = 'quick-screens'").all() as Record<string, any>[];
    expect(lines).toEqual([{ actor: 'server', action: 'quick-screens', reason: expect.stringContaining('6 screens') }]);
    // None of these presses was made with the world running: each shares its turn with the stand.
    expect(quick.signs()).toEqual([]);
    await quick.run.finish('quit');
    const facts = quick.server.db.prepare('SELECT integrity FROM run_facts WHERE run = ?').get(quick.run.ticket.run) as { integrity: string };
    expect(JSON.parse(facts.integrity).page).toContain('gear screen opened 6 times, 0 ms each');

    const person = await aRun('person@example.com');
    const human = async () => {
      for (let i = 0; i < 6; i++) {
        person.run.stop('pause');
        person.server.advance(1500);
        person.run.stop(null);
        person.run.turn(STILL, [EQUIP]);
        for (let t = 0; t < 40; t++) person.run.turn(STILL);
      }
      person.server.advance(8000);
      await person.run.send();
    };
    await human();
    expect(person.row().quick).toBeNull();
    expect(person.server.db.prepare("SELECT COUNT(*) AS n FROM moderation WHERE action = 'quick-screens'").get()).toEqual({ n: 0 });
  });

  it('a note that fails costs the player nothing: the batch is taken all the same', async () => {
    const failing = vi.spyOn(Replays.prototype, 'noteUnpressed').mockRejectedValue(new Error('the storage fell over'));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { says, play, row } = await aRun('broken@example.com');
      says({ kinds: { sell: 9 }, first: [SCRIPT_SELL] });
      await play(60);
      expect(failing).toHaveBeenCalled();
      // The batch is the server's: its ticks and its count on the run, as with no note at all.
      expect(row()).toMatchObject({ batches: 1, ticks: 60 });
      expect(errors.mock.calls.some(([line]) => String(line).includes('outside-script notes failed: the storage fell over'))).toBe(true);
    } finally {
      failing.mockRestore();
      errors.mockRestore();
    }
  });

  it("the back-scan reads the runs' R2 archives, read-only, a page a call", async () => {
    const { server, runs, run, says, play, account, admin, lines } = await aRun('backscan@example.com');
    says({ kinds: { moveCharm: 2 }, first: [SCRIPT_MOVE] });
    await play(300);
    await run.finish('quit');
    // The run's archive as replays.ts writes it (put here: this server archives on its replay's verdict).
    const key = `runs/${account().id}/softcore/${run.ticket.run}.json`;
    const log = JSON.stringify({ diag: { unpressed: { kinds: { moveCharm: 2 }, first: [SCRIPT_MOVE] } } });
    runs.objects.set(key, new TextEncoder().encode(JSON.stringify({ run: run.ticket.run, batches: [{ n: 1, act: 1, log }, { n: 2, act: 1, log: null }] })));
    const before = lines().length;
    const page = await admin('/unpressed/scan?days=1&limit=1');
    expect(page).toMatchObject({ scanned: 1, archived: 1, found: [{ account: account().id, mode: 'softcore', run: run.ticket.run, kinds: { moveCharm: 2 }, note: 'unpressed moveCharm×2 from move (<anonymous>:9:30)' }] });
    expect(page.next).toMatch(/^\d+:r/);
    const rest = await admin(`/unpressed/scan?days=1&limit=1&after=${encodeURIComponent(page.next)}`);
    expect(rest).toMatchObject({ scanned: 0, found: [], next: null });
    // It wrote nothing.
    expect(lines()).toHaveLength(before);
    expect(scanArchive({ batches: [{ act: 1, log: JSON.stringify({ diag: { unpressed: { kinds: { sell: 1 }, first: [OURS] } } }) }] }, 0)).toBeNull();
    const west = turnsOf([12, [EQUIP], 30, [SELL]]);
    const turns = btoa(String.fromCharCode(...west.bytes));
    expect(scanArchiveRunning({ batches: [{ n: 4, act: 2, from_tick: 100, ticks: west.count, turns }] }, 0)).toMatchObject({ calls: { equip: 1, sell: 1 }, first: { act: 2, tick: 112 } });
    expect(server.now).toBeGreaterThan(0);
  });
});
