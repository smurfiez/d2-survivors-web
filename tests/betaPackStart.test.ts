// A start the beta refuses for want of a simulation for the page's game data (HOR-8709): where the page can send its own
// sim pack (the beta app's main process, online/betaPack.ts), the game sends it under the loading screen's line and asks
// once more; where the sending fails it says so; where the pack went and the start is still refused, no RE-EXTRACT, which
// would change nothing. A page with nothing to send says what it always said. Game's own withTicket, on a stand-in.
import { beforeAll, expect, test, vi } from 'vitest';
import { CAMP_APP_FILES, PACK_FAILED, PACK_PREPARING, START_REFUSED } from '../src/game/online/lines.ts';

let here: Record<string, unknown> | null = null;
vi.mock('../src/game/online/page.ts', async (original) => ({ ...(await original<object>()), onlineHere: () => here }));

let Game: { prototype: object };

beforeAll(async () => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('app://game/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
});

const NO_SIMULATION = { status: 426, body: { error: 'build_old', message: 'x', minBuild: null, why: 'no_simulation' } };

/** The game in the camp asking for a start's ticket: the server's answers in turn, and how the page sends its pack. */
async function start(answers: { status: number; body: Record<string, unknown> }[], sendPack?: (data: string) => Promise<{ status: number | null; body: Record<string, unknown> }>) {
  const runStart = vi.fn(async () => answers.shift() ?? { status: 503, body: { error: 'full' } });
  const sent = vi.fn(sendPack ?? (async () => ({ status: 200, body: {} })));
  here = {
    mode: 'softcore',
    client: { runStart, runState: async () => ({ status: 200, body: { open: null } }), transport: { call: vi.fn(), ...(sendPack && { sendPack: sent }) } },
    sync: { mode: 'softcore', newer: false, busy: false, save: { version: 22 }, version: 3, flush: async () => {} },
  };
  const game = Object.create(Game.prototype) as Record<string, any>;
  const say = vi.fn();
  Object.assign(game, { cowTrip: { stop() {} } });
  Object.assign(game, {
    kit: { id: 'sorceress' },
    state: 'camp',
    camp: {},
    dataHashed: '0123456789abcdef',
    onlineRun: null,
    frontend: { open: true, hide: vi.fn(), starting: vi.fn() },
    hud: { banner: vi.fn() },
    onlineElsewhere: async () => true,
    onlineRefused: vi.fn(),
    onlineSay: say,
  });
  const go = vi.fn();
  await game.withTicket({ cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null }, go);
  here = null;
  return { runStart, sent, say, go, frontend: game.frontend };
}

test("the beta app sends its pack under the loading screen's line, then asks once more", async () => {
  const s = await start([NO_SIMULATION, { status: 503, body: { error: 'full' } }], async () => ({ status: 200, body: { data: '0123456789abcdef', stored: true } }));
  expect(s.sent).toHaveBeenCalledTimes(1);
  expect(s.sent).toHaveBeenCalledWith('0123456789abcdef');
  expect(s.frontend.starting).toHaveBeenCalledWith(PACK_PREPARING);
  expect(s.runStart).toHaveBeenCalledTimes(2);
});

test('a pack the server held already counts as sent', async () => {
  const s = await start([NO_SIMULATION, { status: 503, body: { error: 'full' } }], async () => ({ status: 200, body: { stored: false, held: true } }));
  expect(s.runStart).toHaveBeenCalledTimes(2);
});

test('a pack that could not be sent is said plainly, and the start is not asked again', async () => {
  const s = await start([NO_SIMULATION], async () => ({ status: 400, body: { error: 'wrong_hash' } }));
  expect(s.runStart).toHaveBeenCalledTimes(1);
  expect(s.say).toHaveBeenCalledWith(PACK_FAILED, { key: 'online-start' });
  expect(s.go).not.toHaveBeenCalled();
});

test('sent, and still refused for want of a simulation: no RE-EXTRACT, which would change nothing', async () => {
  vi.stubGlobal('d2app', { reextract: async () => {} });
  try {
    const s = await start([NO_SIMULATION, NO_SIMULATION], async () => ({ status: 200, body: { stored: true } }));
    expect(s.runStart).toHaveBeenCalledTimes(2);
    expect(s.sent).toHaveBeenCalledTimes(1);
    expect(s.say).toHaveBeenCalledWith(START_REFUSED, { key: 'online-start' });
  } finally {
    vi.unstubAllGlobals();
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('location', new URL('app://game/play/'));
  }
});

test('a page with nothing to send says what it always said', async () => {
  vi.stubGlobal('d2app', { reextract: async () => {} });
  try {
    const s = await start([NO_SIMULATION]);
    expect(s.runStart).toHaveBeenCalledTimes(1);
    expect(s.frontend.starting).not.toHaveBeenCalledWith(PACK_PREPARING);
    expect(s.say.mock.calls[0][0]).toBe(CAMP_APP_FILES);
  } finally {
    vi.unstubAllGlobals();
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('location', new URL('app://game/play/'));
  }
});
