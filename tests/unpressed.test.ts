// Save actions an online run takes outside the game's own doors (HOR-9108, pageSession.ts noteUnpressed, Game.ts
// `through`). On 4 Dec two accounts' craft runs reached the server with picks and gear changes their logs never got
// (HOR-9034), though every way the game makes them goes through a door that logs it. Each batch's `diag` now says how
// many it took and where they came from: a sign for a moderator, read by no replay, refusing nothing.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fitDiag, LOG_ROOM } from '../src/game/online/run.ts';
import { actDiag, noteActBegan, noteUnpressed, resetPageSession, stackFrames, UNPRESSED_FIRST_KEPT, UNPRESSED_KINDS_MOST } from '../src/game/online/pageSession.ts';

let here: Record<string, unknown> | null = null;
vi.mock('../src/game/online/page.ts', async (original) => ({ ...(await original<object>()), onlineHere: () => here }));

const NONE = [0, 0, 0] as [number, number, number];
const diag = () => actDiag({ gear: NONE, cls: NONE });

const CHROME = [
  'Error',
  '    at Game.act (app://d2-survivors/assets/index-abc123.js:1:900)',
  '    at Game.craftAct (app://d2-survivors/assets/index-abc123.js:1:4521)',
  '    at <anonymous>:1:7',
  '    at chrome-extension://abcdef/content/inject.js:40:12',
].join('\n');

describe('save actions outside the doors, on the act\'s diag (HOR-9108)', () => {
  beforeEach(() => resetPageSession());

  it('says nothing till one is taken, then each kind counted and the first few frames, till the act ends', () => {
    expect(diag()).not.toHaveProperty('unpressed');
    noteUnpressed('craftStep', CHROME);
    noteUnpressed('craftStep', CHROME);
    noteUnpressed('equip', CHROME);
    expect(diag().unpressed).toEqual({
      kinds: { craftStep: 2, equip: 1 },
      first: [0, 1, 2].map(() => ['Game.craftAct (index-abc123.js:1:4521)', '<anonymous>:1:7', 'inject.js:40:12']),
    });
    // A read is a copy: what a batch took never changes under it.
    const read = diag().unpressed!;
    noteUnpressed('equip', CHROME);
    expect(read.kinds.equip).toBe(1);
    noteActBegan();
    expect(diag()).not.toHaveProperty('unpressed');
  });

  it('keeps it small: so many kinds, and the frames of the first few actions alone', () => {
    for (let i = 0; i < UNPRESSED_KINDS_MOST + 5; i++) noteUnpressed(`kind${i}`, CHROME);
    const seen = diag().unpressed!;
    expect(Object.keys(seen.kinds)).toHaveLength(UNPRESSED_KINDS_MOST);
    expect(seen.first).toHaveLength(UNPRESSED_FIRST_KEPT);
  });

  it("never takes a batch's log past its room: the frames go first, the counts stay", () => {
    noteUnpressed('craftStep', CHROME);
    const whole = diag();
    expect(fitDiag(whole, 1_000)).toBe(whole);
    const tight = fitDiag(whole, LOG_ROOM - 50)!;
    expect(tight.unpressed).toEqual({ kinds: { craftStep: 1 }, first: [] });
    // None taken: nothing to fit.
    noteActBegan();
    const plain = diag();
    expect(fitDiag(plain, LOG_ROOM)).toBe(plain);
  });

  it("reads Firefox's and Safari's stacks too, which have no Error line", () => {
    expect(stackFrames('act@http://localhost:5173/src/game/Game.ts:11550:9\ncraftAct@http://localhost:5173/src/game/Game.ts:8292:20\n@debugger eval code:1:1')).toEqual([
      'craftAct@Game.ts:8292:20',
      '@debugger eval code:1:1',
    ]);
    expect(stackFrames(undefined)).toEqual([]);
  });
});

let Game: { prototype: object };

beforeAll(async () => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('https://d2survivors.example/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
});

/** The game mid-run online, on a stand-in for the rest of it: its sync takes every action, and a roll's answer later. */
function playingOnline() {
  const game = Object.create(Game.prototype) as Record<string, any>;
  const answers: (() => void)[] = [];
  here = {
    sync: {
      act: (_action: unknown, _env: unknown, again?: () => void) => {
        if (again) answers.push(again);
        return { ok: true, done: {} };
      },
    },
  };
  Object.assign(game, {
    world: {},
    camp: null,
    state: 'levelUp',
    runId: 0,
    onlineRun: { commanded() {} },
    inputLog: { command() {} },
    doors: 0,
    itemIndex: () => ({ refOf: () => null, find: () => null }),
    actionEnv: () => ({}),
    afterGear() {},
  });
  return { game, answers };
}

describe('the game counts an action taken outside its doors (HOR-9108)', () => {
  beforeEach(() => resetPageSession());

  it('counts a save action no door took, mid-run online, and takes it all the same', () => {
    const { game } = playingOnline();
    expect(game.act({ kind: 'craftStep', cls: 'amazon', step: { kind: 'pick', card: 0 } }).ok).toBe(true);
    expect(diag().unpressed?.kinds).toEqual({ craftStep: 1 });
  });

  it("never one through a door: a screen's press, a command, the frame, a roll's answer", () => {
    const { game, answers } = playingOnline();
    const pick = game.logged('craft', { pick: () => game.act({ kind: 'craftStep', cls: 'amazon', step: { kind: 'pick', card: 0 } }) });
    pick.pick(0);
    // Logged as ever: the run's log still records.
    expect(game.inputLog).not.toBeNull();
    game.through(() => game.act({ kind: 'equip', cls: 'amazon', owner: 'hero', item: 'i1', stash: false }));
    // A roll pressed through a door, waiting for its seed: the action its answer takes later is the roll's, through the
    // door too.
    game.through(() => game.act({ kind: 'gamble', cls: 'amazon' }, () => game.act({ kind: 'gamble', cls: 'amazon' })));
    expect(diag()).not.toHaveProperty('unpressed');
    answers.shift()!();
    expect(diag()).not.toHaveProperty('unpressed');
  });

  it('nothing outside an online run: offline, between runs, in the camp', () => {
    const { game } = playingOnline();
    game.onlineRun = null;
    game.act({ kind: 'equip', cls: 'amazon', owner: 'hero', item: 'i1', stash: false });
    game.onlineRun = { commanded() {} };
    game.camp = {};
    game.act({ kind: 'equip', cls: 'amazon', owner: 'hero', item: 'i1', stash: false });
    expect(diag()).not.toHaveProperty('unpressed');
  });
});
