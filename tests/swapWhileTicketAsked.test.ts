// HOR-8532: W pressed in the online camp while the run's ticket is asked. The ticket's ask carries the hash of the copy
// as it stood (online/run.ts ticket), and the run starts from the server's save; a swap then was a camp save action the
// copy took after that hash, which the server got only after the ticket (applied as the run's own action, or refused
// `run_open` and the copy put back). The page's run dressed her from the copy (set II's Call to Arms on, its Battle
// Orders cast), its replay from the run's start save (set I), and the honest run was refused at its first checked batch
// with set II's skills on the page and no swap in its log: a shape that read as a script's.
// Game's own methods, on a stand-in for the rest of it.
import { beforeAll, beforeEach, expect, test, vi } from 'vitest';

let here: Record<string, unknown> | null = null;
vi.mock('../src/game/online/page.ts', async (original) => ({ ...(await original<object>()), onlineHere: () => here }));
vi.mock('../src/game/audio.ts', async (original) => ({ ...(await original<object>()), itemSound: () => {} }));

let Game: { prototype: object };
let OnlineRun: { ticket: (...a: unknown[]) => Promise<unknown> };
let kitFor: (cls: string) => unknown;
let rollBase: (base: string, rarity: 'magic', level: number, ilvl: number, cls: string) => Record<string, unknown>;
let swapWeapons: (save: unknown, cls: string) => void;

function stubPage() {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('https://d2survivors.example/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
}
beforeEach(stubPage);

beforeAll(async () => {
  stubPage();
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
  ({ OnlineRun } = (await import('../src/game/online/run.ts')) as unknown as { OnlineRun: typeof OnlineRun });
  ({ kitFor } = (await import('../src/game/classes/index.ts')) as unknown as { kitFor: typeof kitFor });
  ({ rollBase } = (await import('../src/game/items.ts')) as unknown as { rollBase: typeof rollBase });
  ({ swapWeapons } = (await import('../src/game/weaponSwap.ts')) as unknown as { swapWeapons: typeof swapWeapons });
});

/** The online camp, its hero an Assassin with a sword in set II; the camp's save actions on her copy (Game.act). */
function campGame() {
  const game = Object.create(Game.prototype) as Record<string, any>;
  const save = {
    version: 18,
    gold: 0,
    heroes: {},
    unlocked: {},
    inventoryByClass: {},
    equippedByClass: { assassin: { weapon: rollBase('Katar', 'magic', 30, 30, 'assassin') } },
    weaponSets: { assassin: { active: 1, weapon: rollBase('Crystal Sword', 'magic', 30, 30, 'assassin') } },
  } as Record<string, any>;
  const act = vi.fn((action: { kind: string; cls: string }) => {
    swapWeapons(save, action.cls);
    return { ok: true, save, done: {} };
  });
  Object.assign(game, {
    cowTrip: { stop() {} },
    // AUTO SWAP's state (HOR-9418), a class field Object.create never sets: the player's swap clears its mark.
    autoSwapState: { out: null },
    kit: kitFor('assassin'),
    save,
    state: 'camp',
    camp: {},
    swapping: false,
    trade: null,
    characterOf: null,
    world: null,
    onlineRun: null,
    frontend: null,
    dataHashed: 'data',
    hud: { campPanelOpen: false, banner() {}, weaponSet() {} },
    act,
    onlineRefused: vi.fn(),
    onlineTicketRefused: vi.fn(),
  });
  here = { client: {}, sync: {}, run: null };
  return { game, act, save };
}

test("W pressed while the run's ticket is asked swaps nothing: the run starts from the save the ticket was asked with", async () => {
  const { game, act, save } = campGame();
  // In the camp before the start, W swaps as ever (a save action, which the ticket's ask sends first).
  expect(game.command('swap')).toBe(true);
  expect(game.command('swap')).toBe(true);
  expect(act).toHaveBeenCalledTimes(2);
  let answer: (ticket: unknown) => void = () => {};
  const ticket = vi.spyOn(OnlineRun, 'ticket').mockImplementation(() => new Promise((done) => (answer = done)));
  try {
    const asking = game.withTicket({ cls: 'assassin', kind: 'terror', difficulty: 'hell', tier: 1 }, () => {});
    await vi.waitFor(() => expect(ticket).toHaveBeenCalled());
    // W, the inventory's I / II tab or the touch toggle, the pad's swap: each comes through the command door.
    expect(game.command('swap')).toBe(false);
    expect(game.command('swap', true)).toBe(false);
    expect(act).toHaveBeenCalledTimes(2);
    expect(save.weaponSets.assassin.active).toBe(1);
    expect(save.equippedByClass.assassin.weapon.base).toBe('Katar');
    // Answered (refused here, so she stays in the camp): W swaps again.
    answer({ refused: 'offline' });
    await asking;
    expect(game.command('swap')).toBe(true);
    expect(act).toHaveBeenCalledTimes(3);
    expect(save.weaponSets.assassin.active).toBe(2);
  } finally {
    ticket.mockRestore();
    here = null;
  }
});
