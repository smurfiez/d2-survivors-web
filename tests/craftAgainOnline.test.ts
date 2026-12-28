// HOR-9025 (three players on Discord, 30 Nov to 2 Dec): online, every Tools of the Trade run meant a walk back
// to Charsi to Collect and start again, where offline a "Craft Again" portal opens where The Smith fell. The portal opens
// only once the item is the hero's (HOR-8618, exitReds): offline it's claimed at the fall, online it never was there, the
// item made by the server's end of the run. The owner, 3 Dec: "ok but with portals?" So online the same portal opens
// once the server has the run's end: the copy made its save (run.ts finished, sync.ts replace 'run'), the item claimed
// there as Charsi's Collect claims it (the server's craftProven takes a won craft run whose proof is still to come,
// HOR-8811), and offline's "Craft Again" stands among the portals, the same way into the next craft.
// Played on a bare Game at the craft's end, with the online page's hooks wired as Game wires them (runOpenNotice.test.ts).
import { beforeAll, describe, expect, test, vi } from 'vitest';

const page = vi.hoisted(() => ({
  hooks: {} as Record<string, (...a: unknown[]) => unknown>,
  run: null,
  client: { notice: async () => ({ status: 500, body: {} }) },
  sync: { newer: false },
}));
vi.mock('../src/game/online/page.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/online/page.ts')>()), onlineHere: () => page }));

let Game: { prototype: object };

beforeAll(async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
});

type Claim = { ok: true; done: { item: { id: string; name: string } } } | { ok: false; error: string };

/**
 * A bare Game where The Smith fell online, the run over or not (`onlineRun`), its portals open or not yet; the copy's
 * craft record as the server's save has it once the end landed (won, its first pick taken and the craft left there), unless `won` is false. `claim` is
 * what Charsi's claim answers; the claim marks the record claimed as the server's does.
 */
function atCraftEnd({ open = false, running = false, won = true, claim = { ok: true, done: { item: { id: 'c1', name: 'Crafted Ring' } } } as Claim | 'pending' } = {}) {
  const game = Object.create(Game.prototype) as Record<string, any>;
  const record: Record<string, unknown> = { seed: 7, magicFind: 0, steps: [{ kind: 'pick', card: 0 }, { kind: 'leave' }], won, at: 1 };
  const banner = vi.fn();
  const opened: string[][] = [];
  const asked: unknown[] = [];
  let later: (() => void) | undefined;
  Object.assign(game, {
    stateNow: 'playing',
    camp: null,
    trade: null,
    characterOf: null,
    forgeWaiting: false,
    craftCollecting: false,
    noticeWatch: 1,
    onlineRun: running ? {} : null,
    kit: { id: 'sorceress' },
    save: { crafts: { sorceress: record } },
    world: { craft: { won: true }, time: 20 },
    hud: { banner, noticesClearOf() {} },
    clearing: { at: 10, x: 0, y: 0, portal: null, portalAt: 0, told: 0, ...(open && { exits: { remove: vi.fn(), arm: vi.fn() }, ways: ['home'] }) },
    // Charsi's claim, the server's answer: marks the record as the server's save does.
    act(action: unknown, again?: () => void) {
      asked.push(action);
      if (claim === 'pending') {
        later = () => {
          claim = { ok: true, done: { item: { id: 'c1', name: 'Crafted Ring' } } };
          again?.();
        };
        return { ok: false, error: 'pending' };
      }
      if (claim.ok) record.claimed = claim.done.item.id;
      return claim;
    },
    // The portals as openExits lays them: where each leads, as exitReds says now.
    openExits(this: Record<string, any>) {
      const ways = ['home', ...this.exitReds().ways];
      opened.push(ways);
      this.clearing.exits = { remove: vi.fn(), arm: vi.fn() };
      this.clearing.ways = ways;
    },
  });
  vi.spyOn(game, 'onlineRedraw' as never).mockImplementation((() => {}) as never);
  vi.spyOn(game, 'craftNote' as never).mockImplementation((() => {}) as never);
  for (const key of Object.keys(page.hooks)) delete page.hooks[key];
  game.onlineHooks();
  return { game, record, banner, opened, asked, reset: page.hooks.reset as (why: string) => void, answer: () => later?.() };
}

describe('online, "Craft Again" opens where The Smith fell once the server has the run\'s end (HOR-9025)', () => {
  test('before the end lands: no "Craft Again", as before (the item not the hero\'s yet)', () => {
    const { game } = atCraftEnd();
    expect(game.exitReds()).toEqual({ labels: [], ways: [] });
  });

  test("the end lands before the portals open: the item claimed at once, and they open with offline's \"Craft Again\"", () => {
    const { game, record, asked, banner, reset } = atCraftEnd();
    reset('run');
    expect(asked).toEqual([{ kind: 'craftClaim', cls: 'sorceress' }]);
    expect(record.claimed).toBe('c1');
    expect(banner).toHaveBeenCalledWith(expect.stringContaining('is yours'), 'crafted', expect.objectContaining({ key: 'craft-claim' }));
    expect(game.exitReds()).toEqual({ labels: [{ text: 'Craft Again', color: 'white' }], ways: ['again'] });
  });

  test('the end lands after the portals opened: they open again, "Craft Again" among them', () => {
    const { game, opened, reset } = atCraftEnd({ open: true });
    const before = game.clearing.exits;
    reset('run');
    expect(before.remove).toHaveBeenCalled();
    expect(opened).toEqual([['home', 'again']]);
    expect(game.clearing.ways).toEqual(['home', 'again']);
    // Nothing more to open: another copy from the server leaves them be.
    reset('run');
    expect(opened.length).toBe(1);
  });

  test("a claim waiting for the server's seed: the portal once it's in", () => {
    const { game, opened, reset, answer } = atCraftEnd({ open: true, claim: 'pending' });
    reset('run');
    expect(opened).toEqual([]);
    answer();
    expect(opened).toEqual([['home', 'again']]);
    expect(game.exitReds().ways).toEqual(['again']);
  });

  test('no room, or a claim refused: no "Craft Again", the item waits with Charsi, said as Collect says it', () => {
    for (const error of ['room', 'craft:unproven']) {
      const { game, opened, banner, reset } = atCraftEnd({ open: true, claim: { ok: false, error } });
      reset('run');
      expect(opened).toEqual([]);
      expect(game.exitReds()).toEqual({ labels: [], ways: [] });
      expect(banner).toHaveBeenCalledWith(expect.any(String), 'normal', expect.objectContaining({ key: 'craft-claim' }));
    }
  });

  test("never while the run is still on, never for a run the server didn't end won, never once she has left the fall", () => {
    // A copy put back mid-run (run.ts adopt): the run isn't over.
    const running = atCraftEnd({ running: true });
    running.reset('run');
    expect(running.asked).toEqual([]);
    // The server's save holds the record unwon: its end wasn't a win.
    const lost = atCraftEnd({ won: false });
    lost.reset('run');
    expect(lost.asked).toEqual([]);
    // Through the blue portal already: the camp's Collect claims it.
    const left = atCraftEnd();
    left.game.clearing = null;
    left.reset('run');
    expect(left.asked).toEqual([]);
    // Another reason the copy was put back (a stale base, a refused move): not the run's end.
    const other = atCraftEnd();
    for (const why of ['stale', 'differs', 'refused', 'run_open']) other.reset(why);
    expect(other.asked).toEqual([]);
  });
});
