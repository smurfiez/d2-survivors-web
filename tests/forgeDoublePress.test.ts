// HOR-8683: a click at Charsi's Forge while the server was slow tempered twice (five players, 26 Nov to 2 Dec: hundreds of
// essences, a Dream on its 9th temper). The anvil ignored a press only while its try was out: a click made meanwhile but
// reaching the page just after the answer was applied tempered again, as did a double click's second half on a service
// that doesn't wait (Upgrade), and a double click on Clean asked and confirmed at once. And online trouble (the server
// out of reach, full, shut) freed the press while the sync still sent the try: the presses meanwhile did nothing, the
// temper landed later with nothing said, and the next press tempered again. Now the buttons grey while a try is out, it
// stays out through the trouble, and for half a second after its answer or first press the service pressed ignores a
// press (Undo and Clean never, HOR-9098).
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { D2Store } from '../src/game/d2screens.ts';

type Said = { text: string; color: string; line?: string };
type Act = (act: string, tell?: (said: Said) => void) => Promise<Said>;
type Store = Record<string, unknown>;
type TryFn = (forge: { act: Act }, act: string, open: boolean, cost: number, essences: number, held: number, shut: string) => Promise<void>;

const forgeTry = (D2Store.prototype as unknown as { forgeTry: TryFn }).forgeTry;

let clock = 0;
afterEach(() => vi.restoreAllMocks());

/** A stand-in for the store's window: its fields forgeTry reads, a greyed set for its controls, what it said. */
function standStore() {
  const greyed = new Set<number>();
  // The anvil's check and Temper's stone (Temper's), then Undo's, Clean's, the Hellforge's and Upgrade's.
  const acts = ['temper', 'temper', 'undo', 'clean', 'hellforge', 'upgrade'];
  const controls = acts.map((act, i) => ({ dataset: { act }, classList: { add: () => greyed.add(i) } }));
  const said: string[] = [];
  const store: Store = {
    forging: false,
    forgeQuietUntil: 0,
    forgeQuietAct: null,
    forgeArmed: null,
    forgeControls: controls,
    shown: null,
    raised: null,
    disarmForge(this: Store) {
      this.forgeArmed = null;
    },
    forgeSay: (text: string) => said.push(text),
    quietForge: (D2Store.prototype as unknown as { quietForge: () => void }).quietForge,
    forgeHeld: (D2Store.prototype as unknown as { forgeHeld: () => boolean }).forgeHeld,
  };
  return { store, greyed, said };
}

/** A Forge whose answers come when the test says, each press counted. */
function slowForge() {
  const pending: ((said: Said) => void)[] = [];
  const tells: ((said: Said) => void)[] = [];
  let tries = 0;
  const act: Act = (_act, tell) => {
    tries++;
    if (tell) tells.push(tell);
    return new Promise((resolve) => pending.push(resolve));
  };
  return { forge: { act }, pending, tells, tries: () => tries };
}

const press = (store: Store, forge: { act: Act }, act = 'temper', held = 3) => forgeTry.call(store, forge, act, true, 1, 100, held, '');

type Held = { forgeHeld: (act: string) => boolean };
const held = (store: Store, act: string) => (D2Store.prototype as unknown as Held).forgeHeld.call(store, act);

describe("Charsi's Forge takes one press for one try (HOR-8683)", () => {
  // Before each test: the stubs go after each one.
  beforeEach(() => {
    vi.stubGlobal('window', { setTimeout: () => 0 });
  });

  test('a press made while the temper waits, reaching the page just after its answer, tempers nothing', async () => {
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const { store } = standStore();
    const slow = slowForge();
    clock = 1000;
    const first = press(store, slow.forge);
    expect(slow.tries()).toBe(1);
    clock = 1600;
    void press(store, slow.forge);
    expect(slow.tries()).toBe(1);
    // The server answers at 3000; the click the player made while it was applied comes in at 3050.
    clock = 3000;
    slow.pending[0]({ text: 'Raised: +1 to All Skills', color: 'gold', line: 's0' });
    await first;
    clock = 3050;
    void press(store, slow.forge);
    expect(slow.tries()).toBe(1);
    // A press once the answer has shown is a temper of its own.
    clock = 3600;
    void press(store, slow.forge);
    expect(slow.tries()).toBe(2);
  });

  test('the buttons grey as a try goes out, so the player sees the click was taken', () => {
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const { store, greyed } = standStore();
    clock = 5000;
    void press(store, slowForge().forge);
    expect([...greyed]).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test("a double click on Upgrade, which doesn't wait for the server, upgrades once", async () => {
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const { store } = standStore();
    let tries = 0;
    const forge = { act: (async () => (tries++, { text: 'Upgraded', color: 'gold' })) as Act };
    clock = 10_000;
    await press(store, forge, 'upgrade');
    clock = 10_150;
    await press(store, forge, 'upgrade');
    expect(tries).toBe(1);
  });

  test("a double click on the Hellforge asks, and doesn't confirm: the second press is one made after reading what's at stake", async () => {
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const { store, said } = standStore();
    let tries = 0;
    const forge = { act: (async () => (tries++, { text: 'Hellforged', color: 'gold' })) as Act };
    clock = 20_000;
    await press(store, forge, 'hellforge', 10);
    expect(said).toEqual(['Press again to risk 10 tempers']);
    clock = 20_120;
    await press(store, forge, 'hellforge', 10);
    expect(tries).toBe(0);
    clock = 21_200;
    await press(store, forge, 'hellforge', 10);
    expect(tries).toBe(1);
  });

  // HOR-9098: the guard held every button after any answer and after Undo's or Clean's first press, and a temper, its
  // Undo and its Confirm waited through it each time (players liked it on the temper alone, 4 Dec). It holds the service pressed alone, and never Undo or Clean.
  test("Undo takes a press the moment a temper's answer shows, and confirms at once", async () => {
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const { store, said } = standStore();
    const tries: string[] = [];
    const forge = { act: (async (act: string) => (tries.push(act), { text: 'Done', color: 'white', line: 's0' })) as Act };
    clock = 70_000;
    await press(store, forge, 'temper');
    clock = 70_050;
    await press(store, forge, 'temper');
    expect(tries).toEqual(['temper']);
    await press(store, forge, 'undo');
    expect(said.at(-1)).toBe('Press again to undo the last temper');
    clock = 70_100;
    await press(store, forge, 'undo');
    expect(tries).toEqual(['temper', 'undo']);
    // Temper again after Undo's answer: Undo held nothing, and Temper's own guard (from 70,000) is over.
    clock = 70_500;
    await press(store, forge, 'temper');
    expect(tries).toEqual(['temper', 'undo', 'temper']);
  });

  test('Clean confirms at once and greys nothing', async () => {
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const { store, greyed } = standStore();
    let tries = 0;
    const forge = { act: (async () => (tries++, { text: 'Cleaned', color: 'white' })) as Act };
    clock = 80_000;
    await press(store, forge, 'clean', 10);
    clock = 80_120;
    await press(store, forge, 'clean', 10);
    expect(tries).toBe(1);
    // Greyed while its try was out only; no guard after.
    greyed.clear();
    expect(held(store, 'clean')).toBe(false);
    expect(held(store, 'temper')).toBe(false);
  });

  test("while the temper waits, the anvil can say why without freeing the press", async () => {
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const { store, said } = standStore();
    const slow = slowForge();
    clock = 30_000;
    const first = press(store, slow.forge);
    slow.tells[0]({ text: "Can't reach the server", color: 'red' });
    expect(said).toEqual(["Can't reach the server"]);
    expect(store.forging).toBe(true);
    clock = 40_000;
    void press(store, slow.forge);
    expect(slow.tries()).toBe(1);
    slow.pending[0]({ text: 'Raised: +1 to All Skills', color: 'gold' });
    await first;
    expect(store.forging).toBe(false);
  });
});

describe('online trouble or the save put back while a Forge try waits (HOR-8683, HOR-9155, Game.ts forgeTrouble, forgeReset)', () => {
  type Stand = {
    forgeWaiting: ((said: Said) => void) | null;
    forgeTell: ((said: Said) => void) | null;
    forgeBusy: boolean;
    forgeTrouble: (said: Said, sent: boolean) => void;
    forgeReset: (sent: boolean) => void;
  };
  let Game: { prototype: object };

  beforeAll(async () => {
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('location', new URL('https://d2survivors.example/play/'));
    const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
    vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
    ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
  });

  function stand() {
    const answers: Said[] = [];
    const told: Said[] = [];
    const game = Object.create(Game.prototype) as Stand;
    Object.assign(game, { forgeWaiting: (said: Said) => answers.push(said), forgeTell: (said: Said) => told.push(said), forgeBusy: true });
    return { game, answers, told };
  }
  const away = { text: "Can't reach the server", color: 'red' };

  test('a try the sync still sends stays out, its buttons held, and the anvil says why', () => {
    const { game, answers, told } = stand();
    game.forgeTrouble(away, true);
    expect(told).toEqual([away]);
    expect(answers).toEqual([]);
    expect(game.forgeBusy).toBe(true);
    expect(game.forgeWaiting).not.toBeNull();
  });

  test('a try the sync no longer holds ends with why', () => {
    const { game, answers, told } = stand();
    game.forgeTrouble(away, false);
    expect(told).toEqual([]);
    expect(answers).toEqual([away]);
    expect(game.forgeBusy).toBe(false);
    expect(game.forgeWaiting).toBeNull();
  });

  // HOR-9155: the save loaded again because the copy differed, the temper still to go: the anvil was freed, said the
  // item was put back, and the temper landed after it.
  test('the save loaded again with the try still to go: it stays out, nothing said, and lands with its answer', () => {
    const { game, answers, told } = stand();
    game.forgeReset(true);
    expect(told).toEqual([]);
    expect(answers).toEqual([]);
    expect(game.forgeBusy).toBe(true);
    expect(game.forgeWaiting).not.toBeNull();
  });

  test('the save put back with the try dropped: it ends, the item the server holds', () => {
    const { game, answers } = stand();
    game.forgeReset(false);
    expect(answers).toEqual([{ text: 'Item updated to its last Forge result', color: 'gold' }]);
    expect(game.forgeBusy).toBe(false);
    expect(game.forgeWaiting).toBeNull();
  });
});

// HOR-9061: the half second's guard after an answer or a first press left the buttons drawn lit, so a press then did
// nothing with nothing to show why (a button took several presses, 3 Dec). The guard stays;
// the buttons grey through it, and the anvil is drawn again, lit, as it ends.
describe("the Forge's buttons grey while they ignore a press (HOR-9061)", () => {
  const timers: { fn: () => void; ms: number }[] = [];
  beforeEach(() => {
    vi.stubGlobal('window', { setTimeout: (fn: () => void, ms: number) => (timers.push({ fn, ms }), timers.length) });
  });
  test("after a temper's answer Temper's grey for the half second a press does nothing, then the anvil is drawn again", async () => {
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const { store, greyed } = standStore();
    const renders: unknown[] = [];
    Object.assign(store, { forgeShows: {}, shown: ['panel'], render: (...args: unknown[]) => renders.push(args) });
    const slow = slowForge();
    clock = 50_000;
    const first = press(store, slow.forge);
    greyed.clear();
    timers.length = 0;
    clock = 51_000;
    slow.pending[0]({ text: 'Raised: +1 to All Skills', color: 'gold' });
    await first;
    // Drawn with the answer, and Temper's greyed through the guard: held at 51,000 and 51,499, free from 51,500. The
    // other services take a press meanwhile (HOR-9098).
    expect([...greyed]).toEqual([0, 1]);
    expect(held(store, 'temper')).toBe(true);
    expect(held(store, 'undo')).toBe(false);
    expect(held(store, 'upgrade')).toBe(false);
    clock = 51_499;
    expect(held(store, 'temper')).toBe(true);
    clock = 51_500;
    expect(held(store, 'temper')).toBe(false);
    const drawn = renders.length;
    const redraw = timers.at(-1)!;
    expect(redraw.ms).toBe(500);
    redraw.fn();
    expect(renders.length).toBe(drawn + 1);
  });

  test("the Hellforge's first press greys it, so its confirming press can't come as a double click's second half", async () => {
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const { store, greyed } = standStore();
    clock = 60_000;
    await press(store, { act: (async () => ({ text: 'Hellforged', color: 'gold' })) as Act }, 'hellforge', 10);
    expect([...greyed]).toEqual([4]);
    expect(held(store, 'hellforge')).toBe(true);
    expect(held(store, 'temper')).toBe(false);
    clock = 60_500;
    expect(held(store, 'hellforge')).toBe(false);
  });
});
