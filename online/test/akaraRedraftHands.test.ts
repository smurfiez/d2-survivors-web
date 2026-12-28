// HOR-7956 reopened (HOR-8083, 16 Nov, 35237ec51): the camp froze again after Akara's reset, on a build with its
// hand-over fix. Akara's reset, the hand-over and the whole online re-draft (Game.ts redraftOnline, redraftHand,
// redraftEnded) played on a stand-in for the camp's Game against the account object, every hand to its end, with the
// HUD's level-up screen shutting its cards as one is pressed (hud.ts showLevelUp). A step the server refused (the save
// moved on under it: another device, a run's batch; or a run open elsewhere), or one pressed while another hero's roll
// waited (dropped, sync.ts ON_A_HAND), never ran its handler again:
// the cards shut, no hand came, the camp held still. Now the hand the server holds comes back to press again
// (Game.ts redraftAgainIfLost).
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Body = { kind: string } & Record<string, unknown>;
type Result = { ok: true; done: Record<string, any> } | { ok: false; error: string };
interface Sync {
  act(body: Body, env?: unknown, again?: () => void): Result;
  flush(): Promise<void>;
  redrafts: Record<string, unknown>;
  busy: boolean;
  rolling: boolean;
}
interface Row {
  label: string;
  disabled?: boolean;
  run: () => void;
}
interface Hand {
  pick(index: number): void;
  reroll(): void;
  skip(): void;
  banish(index: number): void;
  done?: () => void;
}

const game = {
  sync: '../../src/game/online/sync.ts',
  api: '../../src/game/online/api.ts',
  scenarios: '../../tests/saveScenarios.ts',
  random: '../../tests/random.ts',
  classes: '../../src/game/classes/index.ts',
  player: '../../src/game/player.ts',
  Game: '../../src/game/Game.ts',
};

let here: { sync: Sync } | null = null;
/** Whether a call's answer is lost on its way back (set by a test). */
let lose: (path: string, payload: unknown) => boolean = () => false;
/** What happens on the server's side just before a call reaches it (set by a test). */
let before: (path: string, payload: unknown, db: { prepare(sql: string): { run(...args: unknown[]): unknown } }) => void = () => {};
const kindsOf = (payload: unknown) => ((payload as { actions?: { kind: string }[] })?.actions ?? []).map((a) => a.kind);
vi.mock('../../src/game/online/page.ts', async (original) => ({ ...(await original<object>()), onlineHere: () => here }));

const { OnlineSync } = (await import(game.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(game.api)) as {
  OnlineClient: new (transport: unknown) => { load(mode: string): Promise<{ body: { version: number; save: Save; hash: string } }> };
};
const { CLS, SCENARIOS } = (await import(game.scenarios)) as { CLS: string; SCENARIOS: { name: string; save(): Save }[] };
const { seedRandom } = (await import(game.random)) as { seedRandom(seed: number): void };
const { kitFor } = (await import(game.classes)) as { kitFor(cls: string): Save };
const { newPlayer } = (await import(game.player)) as { newPlayer(cls: string, view: unknown): Save };

let Game: { prototype: object };

beforeAll(async () => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('https://d2survivors.example/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
  ({ Game } = (await import(game.Game)) as { Game: { prototype: object } });
});

async function player(scenario: string, edit: (save: Save) => void) {
  seedRandom(8083);
  const save = SCENARIOS.find((s) => s.name === scenario)!.save();
  save.gold = 3_000_000;
  edit(save);
  const server = testServer();
  const { body } = await signIn(server, 'drafter@example.com', { session: 'bearer' });
  const token = body.session.token!;
  let db: { prepare(sql: string): { run(...args: unknown[]): unknown } } | null = null;
  const transport = {
    async call(method: string, path: string, payload?: unknown) {
      if (db) before(path, payload, db);
      const answer = await server.call(method, path, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' }, ...(payload !== undefined && { body: payload }) });
      const read = { status: answer.status, body: (await answer.json()) as Record<string, any> };
      // A lossy connection: the server applied the call, its answer never came back.
      if (lose(path, payload)) return { status: null, body: {} };
      return read;
    },
  };
  const client = new OnlineClient(transport);
  await client.load('softcore');
  db = server.accounts.objects.get(`${body.account.id}:softcore`)!.storage.db;
  db!.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(save));
  const loaded = await client.load('softcore');
  const hooks = { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() };
  const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, hooks);
  here = { sync };
  return { sync, save: loaded.body.save, hooks };
}

/** The camp's Game on a stand-in: Akara's menu, the hand-over and the re-draft its own, the screens recorded. */
function camp(save: Save, sync: Sync) {
  let rows: Row[] = [];
  const hands: Hand[] = [];
  const said: string[] = [];
  let ended = 0;
  const open = { now: false };
  const stand = Object.create(Game.prototype) as Record<string, any>;
  Object.assign(stand, {
    save,
    kit: kitFor(CLS),
    camp: { view: { npc: () => ({}) } },
    world: { player: newPlayer(CLS, {}), time: 0 },
    build: null,
    stateNow: 'camp',
    input: { release() {} },
    cowTrip: { stop() {} },
    hud: { hideNpcMenu() {}, banner: (line: string) => said.push(line), closeLevelUp() {}, charLine() {} },
    showCampMenu: (_id: string, shown: Row[]) => (rows = shown),
    act: (body: Body, again?: () => void) => sync.act(body, {}, again),
    render() {},
    classArt: { want() {} },
    makePlayer: () => newPlayer(CLS, {}),
    // The HUD's level-up screen (hud.ts showLevelUp): a card, Skip or Done closes it as it's pressed, before the step goes.
    showLevelUp: (_views: unknown, _build: unknown, actions: Hand) => {
      const close = <A extends unknown[]>(go: (...a: A) => void) => (...a: A) => ((open.now = false), go(...a));
      open.now = true;
      hands.push({ ...actions, pick: close(actions.pick), skip: close(actions.skip), ...(actions.done && { done: close(actions.done) }) });
    },
    restandHero: async () => void ended++,
  });
  stand.openAkara();
  return { stand, rows: () => rows, hands, said, ended: () => ended, open };
}

async function settle(sync: Sync) {
  for (let i = 0; i < 12 && sync.busy; i++) await sync.flush();
  // And what the game does once nothing waits (Game.ts redraftHand's step, a moment later).
  await new Promise((resolve) => setTimeout(resolve, 40));
  for (let i = 0; i < 12 && sync.busy; i++) await sync.flush();
}

type Press = (hand: Hand, sync: Sync) => Promise<void> | void;
const OTHER = CLS === 'barbarian' ? 'amazon' : 'barbarian';
const BOOK = (s: Save) => void (s.cain = { ...s.cain, quests: { ...s.cain?.quests, [CLS]: { ...s.cain?.quests?.[CLS], N6: '1' } } });

/** Akara's reset and every hand of the re-draft, each pressed by `press`, to its end: what was shown and said. */
async function playThrough(press: Press, edit: (s: Save) => void = BOOK, scenario = 'CONTINUE: her run gone on into Nightmare, saved in Act II', loadedOver = false) {
  const { sync, save, hooks } = await player(scenario, edit);
  const c = camp(save, sync);
  const reset = () => c.rows().find((row) => row.label === 'Re-draft your skills' && !row.disabled)!;
  reset().run();
  reset().run();
  await settle(sync);
  let steps = 0;
  while (c.ended() === 0 && steps < 400) {
    const shown = c.hands.length;
    expect(shown, `a hand after ${steps} steps (said: ${c.said.join(' | ')})`).toBeGreaterThan(0);
    const hand = c.hands[shown - 1];
    if (hand.done) hand.done();
    else await press(hand, sync);
    await settle(sync);
    // No hand yet: what the game does once nothing waits (Game.ts redraftAgainIfLost) looks a moment later.
    if (c.hands.length === shown && c.ended() === 0) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await settle(sync);
    }
    steps++;
    expect(c.hands.length > shown || c.ended() > 0, `step ${steps}: no next hand and no end (rolling ${sync.rolling}, said: ${c.said.slice(-3).join(' | ')})`).toBe(true);
    expect(c.open.now || c.ended() > 0, `step ${steps}: the cards closed and none shown again`).toBe(true);
  }
  expect(c.ended()).toBe(1);
  // A refusal puts the server's save over the copy (sync.ts replace), as it should; nothing else does.
  if (!loadedOver) expect(hooks.reset).not.toHaveBeenCalled();
}

describe("Akara's reset online, every hand of the re-draft to its end (HOR-8083)", { timeout: 60_000 }, () => {
  it('one press a hand', () => playThrough((hand) => hand.pick(0)));
  it('a card pressed twice', () => playThrough((hand) => (hand.pick(0), hand.pick(0))));
  it('two cards tapped at once', () => playThrough((hand) => (hand.pick(0), hand.pick(1))));
  it('Reroll, then a card on the old hand before its answer', () => playThrough((hand) => (hand.reroll(), hand.pick(0))));
  it('Skip, then a card on the old hand before its answer', () => playThrough((hand) => (hand.skip(), hand.pick(0))));
  it('a card pressed, and again once the answer is in', () =>
    playThrough(async (hand, sync) => {
      hand.pick(0);
      await settle(sync);
      hand.pick(0);
    }));
  it('no Tome or Book read: nothing to hand back', () => playThrough((hand) => hand.pick(0), () => {}));
  it("a card pressed while another hero's roll waits for its seed: the step dropped behind it, the hand shown again", async () => {
    let rolled = 0;
    let waited = 0;
    await playThrough((hand, sync) => {
      // Another hero's smith's wares rolled (her re-draft holds only her own actions, `busy`): waiting as the card is
      // pressed, the step is dropped (sync.ts ON_A_HAND).
      if (rolled++ === 2) {
        const r = sync.act({ kind: 'shopShown', cls: OTHER, stock: true, imbue: true, gamble: true, akara: false });
        if (!r.ok && r.error === 'pending') waited++;
      }
      hand.pick(0);
    });
    expect(waited).toBe(1);
  });
  it("a card's step refused as stale: the save moved on the server meanwhile (another device, a run's batch)", async () => {
    let picks = 0;
    before = (path, payload, db) => {
      if (path.includes('/act') && kindsOf(payload).includes('redraftPick') && picks++ === 2) db.prepare('UPDATE save SET version = version + 1 WHERE one = 1').run();
    };
    try {
      await playThrough((hand) => hand.pick(0), BOOK, undefined, true);
    } finally {
      before = () => {};
    }
    expect(picks).toBeGreaterThan(2);
  });
  it("a re-draft step's answer lost on a lossy connection, the server having applied it", async () => {
    let lost = 0;
    lose = (path, payload) => {
      const kinds = ((payload as { actions?: { kind: string }[] })?.actions ?? []).map((a) => a.kind);
      return path.includes('/act') && kinds.includes('redraftPick') && lost++ === 2;
    };
    try {
      await playThrough((hand) => hand.pick(0));
    } finally {
      lose = () => false;
    }
    expect(lost).toBeGreaterThan(2);
  });
  it('a Hell hero (a saved Terror tier run over a Hell bank: 78 levels to place)', () => playThrough((hand) => hand.pick(0), BOOK, 'a saved Terror tier run over a Hell bank'));
});
