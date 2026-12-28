// HOR-8953: an online page redraws what's open when the server's answer comes in (Game.ts onlineRedraw, the sync's
// `reset` and `changed`): the character screen, or the trade window standing open. Never one that isn't. A Pit tier
// goes on into the next with no camp between (HOR-8286), and the camp was the only place a trade window's scope was
// dropped (layCamp) besides the window's own way out, so a scope left over stayed on into the next tiers. A server's
// answer at a tier's exits (or mid-act) drew Charsi's window from it on the page alone: no logged command opened it,
// its replay never had it, and the player's Esc on it (`gear release`, `town leave`) was refused ("no gear screen to
// press release on", many of one player's Terror runs). Played here on a bare Game, with the online page's hooks
// wired as Game wires them.
import { beforeAll, describe, expect, test, vi } from 'vitest';

type Hooks = { reset(why: string): void; changed(): void; settled(): void };
const page = vi.hoisted(() => ({
  hooks: {} as Record<string, (...a: unknown[]) => unknown>,
  // A run under way: the notice isn't asked (Game.onlineHooks' ask).
  run: {},
  client: { notice: async () => ({ status: 500, body: {} }) },
  sync: { newer: false },
}));
vi.mock('../src/game/online/page.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/online/page.ts')>()), onlineHere: () => page }));
// The craft as its record's steps make it (HOR-8872's tests: craftSave.ts craftOf), stood in by how many steps it was
// played from, as its real deal needs the item tables. Not done: one pick of seven taken.
const craftOfSteps = vi.hoisted(() => (record: { steps: unknown[] }) => ({ steps: record.steps.length, picks: [{ line: 'Tiara' }], offer: [{ line: 'a', tier: 0, handicap: {} }], left: false, seed: 1 }));
vi.mock('../src/game/craftSave.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/craftSave.ts')>()), craftOf: (_cls: string, record: { steps: unknown[] }) => craftOfSteps(record) }));

type Bare = Record<string, any>;
let Game: { prototype: object };

beforeAll(async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
});

/** The trade scope a smith's window mid-run holds (Game.openSmith): Charsi's, beside a Pit tier's blue portal. */
const smithScope = () => ({ cls: 'amazon', upgrades: false, smith: 'charsi', back: vi.fn(), leaveLabel: 'Back (Esc)', startOn: 'store', resurrects: true });

/**
 * A bare Game at a Pit tier's exits online, in `state`, its trade scope `trade`: the page's hooks wired as Game wires
 * them (onlineHooks). What would draw a window is watched: Game's own showTown, the HUD's, and the save actions.
 */
function atExits(state: string, trade: ReturnType<typeof smithScope> | null) {
  const game = Object.create(Game.prototype) as Bare;
  const hudTown = vi.fn();
  const act = vi.fn(() => ({ ok: false, error: 'pending' }));
  Object.assign(game, {
    stateNow: state,
    trade,
    characterOf: null,
    forgeWaiting: false,
    craftCollecting: null,
    noticeWatch: 1,
    world: { terror: { tier: 575 }, player: { x: -92, y: 87 } },
    clearing: { exits: { portals: [] }, smith: { x: -265, y: 134 } },
    hud: { showTown: hudTown, banner() {} },
    act,
  });
  const drawn = vi.spyOn(game, 'showTown' as never).mockImplementation((() => void hudTown()) as never);
  for (const key of Object.keys(page.hooks)) delete page.hooks[key];
  game.onlineHooks();
  return { game, hooks: page.hooks as unknown as Hooks, drawn, hudTown, act };
}

describe("an online page's redraw (HOR-8953)", () => {
  test("a server's answer at the exits opens no trade window from a scope left over: no logged command opened it", () => {
    const { game, hooks, drawn, hudTown, act } = atExits('playing', smithScope());
    // The copy made the server's again (a run's batch answered with its save, a refusal, a reload)...
    hooks.reset('run');
    // ...and an action answered with no handler of its own to run again.
    hooks.changed();
    expect(drawn).not.toHaveBeenCalled();
    expect(hudTown).not.toHaveBeenCalled();
    // No window, so no shop shown (its `shopShown` roll) and nothing for the Esc to press.
    expect(act).not.toHaveBeenCalled();
    expect(game.state).toBe('playing');
  });

  test('the trade window standing open (a smith\'s, mid-run) is drawn again on each answer', () => {
    const { hooks, drawn } = atExits('town', smithScope());
    hooks.reset('run');
    hooks.changed();
    expect(drawn).toHaveBeenCalledTimes(2);
  });

  test('the character screen open (from a trade window too) is drawn again, never the trade window under it', () => {
    const { game, hooks, drawn } = atExits('character', smithScope());
    const redraw = vi.fn();
    game.characterOf = { cls: 'amazon', redraw };
    hooks.reset('run');
    expect(redraw).toHaveBeenCalledTimes(1);
    expect(drawn).not.toHaveBeenCalled();
  });

  test('in the camp, a scope left over opens nothing either', () => {
    const { hooks, drawn } = atExits('camp', smithScope());
    hooks.reset('refused');
    expect(drawn).not.toHaveBeenCalled();
  });
});

describe("Tools of the Trade's pick open as the server's answer comes in (HOR-8872)", () => {
  /** A bare Game paused on a craft's pick online, its screen `open`: the page's copy holds `steps`. */
  function atPick(open: boolean, steps: unknown[]) {
    const { game, hooks } = atExits('levelUp', null);
    const save = { crafts: { sorceress: { seed: 1, magicFind: 0, steps, won: false } } };
    const shown: unknown[] = [];
    const show = vi.fn();
    Object.assign(game, {
      save,
      kit: { id: 'sorceress' },
      world: { craft: { wave: 2, between: true, state: craftOfSteps(save.crafts.sorceress) } },
      craftPicks: { open, show },
      hud: { banner() {}, d2Printer: () => null },
    });
    // The view is the craft's state as the screen is drawn: what the player sees and presses.
    vi.spyOn(game, 'craftPickView' as never).mockImplementation((() => (shown.push(game.world.craft.state), {})) as never);
    return { game, hooks, save, show, shown };
  }
  const pick = { kind: 'pick', card: 0 };

  test("the server's save put back over the copy (a step refused, or the copy stale) redraws the pick from its craft", () => {
    const { game, hooks, save, show, shown } = atPick(true, [pick, { kind: 'reroll' }]);
    // The server never took the reroll: its save, put back in place (sync.ts replace), holds the pick alone. Left on the
    // copy's cards, the next press took a card of the server's deal the player never saw, and Charsi handed over an item
    // with other lines than the box showed.
    save.crafts.sorceress.steps = [pick];
    hooks.reset('stale');
    expect(show).toHaveBeenCalledTimes(1);
    expect(shown).toEqual([craftOfSteps({ steps: [pick] })]);
    expect(game.world.craft.state).toEqual(craftOfSteps({ steps: [pick] }));
    expect(game.state).toBe('levelUp');
  });

  test('no pick open (the waves playing, or the harness picking unseen): nothing drawn, the craft left as the run holds it', () => {
    const { game, hooks, save, show } = atPick(false, [pick, { kind: 'reroll' }]);
    const before = game.world.craft.state;
    save.crafts.sorceress.steps = [pick];
    hooks.reset('stale');
    expect(show).not.toHaveBeenCalled();
    expect(game.world.craft.state).toBe(before);
  });
});

describe("a run's start (HOR-8953)", () => {
  test('shuts the screens left open and drops a trade scope left over: "Terror N+1" starts with none, as the camp did', () => {
    const game = Object.create(Game.prototype) as Bare;
    const closeScreens = vi.fn();
    Object.assign(game, { hud: { closeScreens }, trade: smithScope() });
    game.shutScreens();
    expect(closeScreens).toHaveBeenCalledTimes(1);
    expect(game.trade).toBeNull();
  });
});
