// HOR-9011 (players on Discord, 2 Dec: a held item kept going back by itself): while a run is under way on the account on another device or tab,
// the server refuses every camp move (account.ts act, `run_open`, HOR-7601) and answers with its save, which the page
// takes (sync.ts send → replace). Nothing said it, so each move came undone a few seconds after it was made, as if the
// gear set just worn were put back by itself. Now the camp says why, as it says its other trouble (CAMP_UNREACHABLE):
// a banner, one at a time however many moves are refused. The rule itself is as it was.
// Played on a bare Game in the camp, with the online page's hooks wired as Game wires them (tests/onlineRedraw.test.ts).
import { beforeAll, describe, expect, test, vi } from 'vitest';

const page = vi.hoisted(() => ({
  hooks: {} as Record<string, (...a: unknown[]) => unknown>,
  // A run under way: the notice isn't asked (Game.onlineHooks' ask).
  run: {},
  client: { notice: async () => ({ status: 500, body: {} }) },
  sync: { newer: false },
}));
vi.mock('../src/game/online/page.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/online/page.ts')>()), onlineHere: () => page }));

let Game: { prototype: object };
let lines: typeof import('../src/game/online/lines.ts');

beforeAll(async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
  lines = await import('../src/game/online/lines.ts');
});

/** A bare Game standing in the online camp, the page's hooks wired (Game.onlineHooks), its banners watched. */
function inCamp() {
  const game = Object.create(Game.prototype) as Record<string, any>;
  const banner = vi.fn();
  Object.assign(game, {
    stateNow: 'camp',
    trade: null,
    characterOf: null,
    forgeWaiting: false,
    craftCollecting: null,
    noticeWatch: 1,
    hud: { banner },
  });
  vi.spyOn(game, 'onlineRedraw' as never).mockImplementation((() => {}) as never);
  for (const key of Object.keys(page.hooks)) delete page.hooks[key];
  game.onlineHooks();
  return { reset: page.hooks.reset as (why: string) => void, banner };
}

describe('a camp move refused while a run is under way elsewhere says so (HOR-9011)', () => {
  test("the copy put back on a `run_open` refusal: the camp's banner says a run is under way on another device or tab", () => {
    const { reset, banner } = inCamp();
    reset('run_open');
    expect(lines.CAMP_RUN_ELSEWHERE).toBe('A run is under way on another device or tab. Changes in the camp are undone until it ends.');
    expect(banner).toHaveBeenCalledWith(lines.CAMP_RUN_ELSEWHERE, 'normal', expect.objectContaining({ key: 'online-run-open' }));
  });

  test('each refused move says it again under the one key, so the banners replace each other and never stack', () => {
    const { reset, banner } = inCamp();
    reset('run_open');
    reset('run_open');
    expect(banner).toHaveBeenCalledTimes(2);
    expect(new Set(banner.mock.calls.map((call) => call[2].key))).toEqual(new Set(['online-run-open']));
  });

  test("the copy put back for anything else says nothing of a run elsewhere: a stale base, a hash that differs, a run's batch, a reload", () => {
    const { reset, banner } = inCamp();
    for (const why of ['stale', 'differs', 'run', 'refused', 'locked', 'tail', 'training']) reset(why);
    expect(banner).not.toHaveBeenCalled();
  });
});
