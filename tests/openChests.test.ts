// the owner, 31 Dec: GAME OPTIONS' AUTO OPEN CHESTS. On, as an act's portal opens its unopened chests open by themselves
// (pickups.ts openEndChests), queued as chests the hero walked onto, whether or not PULL LOOT pulls her gear; off, they
// lie where they fell. It moves what plays, so a run's log keeps it as the act began (ActStart.openChests) and each change
// in a run (the `openChestsOn` command), as PULL LOOT's, and its replay opens or leaves them as the run did.
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Command } from '../src/game/commands.ts';
import { openChests, reloadOpenChests, setOpenChests, watchOpenChests } from '../src/game/openChests.ts';
import { reloadEndPull, setEndPull, watchEndPull } from '../src/game/endPull.ts';
import { OPEN_CHESTS_HINT, optionRows } from '../src/game/frontend/optionRows.ts';
import { PORTAL_DELAY } from '../src/game/actPortal.ts';

const calls = vi.hoisted(() => ({ open: 0, pull: 0, refill: 0, order: [] as string[] }));
vi.mock('../src/game/pickups.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/pickups.ts')>()),
  pullActFloor: () => {},
  openEndChests: () => {
    calls.open++;
    calls.order.push('open');
    return 0;
  },
  pullEndPile: () => {
    calls.pull++;
    calls.order.push('pull');
    return 0;
  },
  refillEndPile: () => {
    calls.refill++;
    calls.order.push('refill');
    return 0;
  },
}));
// The portal as a spot with a gate, drawn nowhere.
vi.mock('../src/game/portal.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/portal.ts')>()),
  Portal: class {
    x: number;
    y: number;
    constructor(_world: unknown, x: number, y: number) {
      this.x = x;
      this.y = y;
    }
    under() {
      return false;
    }
    through() {
      return false;
    }
  },
}));
vi.mock('../src/game/audio.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/audio.ts')>()),
  play: () => {},
}));

type Bare = Record<string, any> & { command: (call: string, ...args: unknown[]) => unknown; replayCommand: (c: Command) => unknown };
let Game: { prototype: object };

beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
});

beforeEach(() => {
  localStorage.removeItem('d2s:auto-open-chests');
  localStorage.removeItem('d2s:end-pull');
  reloadOpenChests();
  reloadEndPull();
  calls.open = calls.pull = calls.refill = 0;
  calls.order.length = 0;
});
afterEach(() => {
  watchOpenChests(null);
  watchEndPull(null);
  localStorage.removeItem('d2s:auto-open-chests');
  localStorage.removeItem('d2s:end-pull');
  reloadOpenChests();
  reloadEndPull();
});

/** A bare Game in Act I's run, Andariel fallen PORTAL_DELAY ago and her portal not yet open, its log kept. */
function atTheFall() {
  const commands: Command[] = [];
  const world = { act: 0, time: PORTAL_DELAY + 0.1, farm: false, tristram: false, terror: null, player: { x: 0, y: 0 }, pickups: [] };
  const game = Object.create(Game.prototype) as Bare;
  Object.assign(game, {
    stateNow: 'playing',
    camp: null,
    world,
    save: {},
    kit: { id: 'sorceress' },
    clearing: { at: 0, x: 0, y: 300, portal: null, portalAt: 0, smith: null, tyrael: null },
    inputLog: { command: (c: Command) => void commands.push(c) },
    onlineRun: { commanded: () => {} },
    passOver: { at: -1, commands: [] },
    loggedInReplay: null,
    hud: { noticesClearOf: () => {}, banner: () => {} },
    shadows: {},
    lootAround: () => [],
    sight: () => ({ x: -500, y: -300, width: 1000, height: 600 }),
    clearSpot: (spot: { x: number; y: number }) => spot,
    portalSmith: () => null,
  });
  return { game, commands };
}

describe("GAME OPTIONS' AUTO OPEN CHESTS", () => {
  test('on by default, kept off in this browser once turned off, and on again', () => {
    expect(openChests()).toBe(true);
    setOpenChests(false);
    expect(localStorage.getItem('d2s:auto-open-chests')).toBe('0');
    reloadOpenChests();
    expect(openChests()).toBe(false);
    setOpenChests(true);
    expect(localStorage.getItem('d2s:auto-open-chests')).toBeNull();
    reloadOpenChests();
    expect(openChests()).toBe(true);
  });

  test('GAME OPTIONS has its line under PULL LOOT, with its hint', () => {
    const rows = optionRows('game', { inGame: false, updates: false, files: true });
    const at = rows.findIndex((row) => row.toggle === 'pull');
    expect(rows[at + 1]).toEqual({ label: 'AUTO OPEN CHESTS', toggle: 'chests', hint: OPEN_CHESTS_HINT });
    // One short line, as PULL LOOT's (HOR-1221).
    expect(OPEN_CHESTS_HINT.length).toBeLessThanOrEqual(30);
  });

  test("with both options on, the portal's opening opens the chests before the gear is pulled, and refills the pile as it waits", () => {
    const { game } = atTheFall();
    game.waitForPortal(1 / 60);
    expect(game.clearing.portal).not.toBeNull();
    expect([calls.open, calls.pull, calls.refill, calls.order]).toEqual([1, 1, 0, ['open', 'pull']]);
    // Each tick it waits, the pile is refilled as its pieces leave the floor.
    game.waitForPortal(1 / 60);
    expect(calls.refill).toBe(1);
  });

  test('off, chests stay on the floor as the gear is pulled', () => {
    setOpenChests(false);
    const { game } = atTheFall();
    game.waitForPortal(1 / 60);
    expect([calls.open, calls.pull]).toEqual([0, 1]);
  });

  test('on with PULL LOOT off, chests still open and the gear stays where it fell', () => {
    setEndPull(false);
    const { game } = atTheFall();
    game.waitForPortal(1 / 60);
    expect([calls.open, calls.pull]).toEqual([1, 0]);
    game.waitForPortal(1 / 60);
    expect(calls.refill).toBe(0);
  });

  test("turned off or on in a run, the run's log keeps it, and its replay sets it without logging again", () => {
    const { game, commands } = atTheFall();
    watchOpenChests((on) => game.logCommand({ game: 'openChestsOn' }, [on]));
    setOpenChests(false);
    setOpenChests(false);
    expect(commands).toEqual([{ game: 'openChestsOn', args: [false] }]);

    setOpenChests(true);
    commands.length = 0;
    const replay = atTheFall();
    watchOpenChests((on) => replay.game.logCommand({ game: 'openChestsOn' }, [on]));
    replay.game.replayCommand({ game: 'openChestsOn', args: [false] } as Command);
    expect(openChests()).toBe(false);
    expect(commands).toEqual([]);
    replay.game.waitForPortal(1 / 60);
    expect([calls.open, calls.pull]).toEqual([0, 1]);
  });

  test("the act's log header keeps AUTO OPEN CHESTS as the act began: absent while on, false while off", () => {
    const header = (on: boolean) => {
      setOpenChests(on);
      const { game } = atTheFall();
      Object.assign(game, {
        world: { act: 0, time: 0, player: { x: 0, y: 0 }, pickups: [], random: { seed: 1, state: 2 }, view: { halfW: 400, halfH: 300 } },
        runStartMode: 'fresh',
        runStartSave: 'save',
        recordInput: true,
        bank: { field: 'field', lockstep: false },
        onlineRun: null,
        actStream: () => 0,
        notePacing: () => {},
        finishInputLog: () => null,
      });
      game.beginActLog();
      return game.inputLog.header.start as { openChests?: false };
    };
    expect(header(true).openChests).toBeUndefined();
    expect(header(false).openChests).toBe(false);
  });
});
