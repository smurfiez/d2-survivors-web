// HOR-8113 (the owner, 17 Nov: "make the end-of-run item pull an option, on by default"): GAME OPTIONS' PULL LOOT. On,
// as an act's portal opens its gear and chests fly to a pile round the hero (HOR-8004, pickups.ts pullEndPile); off,
// they lie where they fell. It moves what plays, so a run's log keeps it as the act began (ActStart.endPull) and each
// change in a run (the `endPullOn` command), as AUTO STATS's, and its replay pulls or leaves them as the run did.
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Command } from '../src/game/commands.ts';
import { endPull, reloadEndPull, setEndPull, watchEndPull } from '../src/game/endPull.ts';
import { optionRows, PULL_LOOT_HINT } from '../src/game/frontend/optionRows.ts';
import { PORTAL_DELAY } from '../src/game/actPortal.ts';

const pulled = vi.hoisted(() => ({ count: 0 }));
vi.mock('../src/game/pickups.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/pickups.ts')>()),
  pullActFloor: () => {},
  pullEndPile: () => void pulled.count++,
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
  localStorage.removeItem('d2s:end-pull');
  reloadEndPull();
  pulled.count = 0;
});
afterEach(() => {
  watchEndPull(null);
  localStorage.removeItem('d2s:end-pull');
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

describe("GAME OPTIONS' PULL LOOT (HOR-8113)", () => {
  test('on by default, kept off in this browser once turned off, and on again', () => {
    expect(endPull()).toBe(true);
    setEndPull(false);
    expect(localStorage.getItem('d2s:end-pull')).toBe('0');
    reloadEndPull();
    expect(endPull()).toBe(false);
    setEndPull(true);
    expect(localStorage.getItem('d2s:end-pull')).toBeNull();
    reloadEndPull();
    expect(endPull()).toBe(true);
  });

  test('GAME OPTIONS has its line, ON or OFF, with its hint, and grows past nine lines nowhere', () => {
    for (const where of [
      { inGame: false, updates: false, files: true },
      { inGame: false, updates: true, files: false },
      { inGame: true, updates: false, files: true },
    ]) {
      const rows = optionRows('game', where);
      expect(rows.find((row) => row.toggle === 'pull')).toEqual({ label: 'PULL LOOT', toggle: 'pull', hint: PULL_LOOT_HINT });
      // AUTO OPEN CHESTS sits directly under PULL LOOT.
      expect(rows[rows.findIndex((row) => row.toggle === 'pull') + 1]).toEqual({ label: 'AUTO OPEN CHESTS', toggle: 'chests', hint: 'Chests open on their own' });
      expect(rows.length).toBeLessThanOrEqual(9);
    }
    // One short line, as AUTO STATS's (HOR-1221).
    expect(PULL_LOOT_HINT.length).toBeLessThanOrEqual(30);
  });

  test("on, the act's portal opening pulls its gear and chests to her; off, it leaves them", () => {
    const on = atTheFall();
    on.game.waitForPortal(1 / 60);
    expect(on.game.clearing.portal).not.toBeNull();
    expect(pulled.count).toBe(1);

    setEndPull(false);
    const off = atTheFall();
    off.game.waitForPortal(1 / 60);
    expect(off.game.clearing.portal).not.toBeNull();
    expect(pulled.count).toBe(1);
  });

  test("turned off or on in a run, the run's log keeps it, and its replay sets it so", () => {
    const { game, commands } = atTheFall();
    watchEndPull((on) => game.logCommand({ game: 'endPullOn' }, [on]));
    // Options' line flips it directly (screens.ts), as AUTO STATS's: the watcher logs it.
    setEndPull(false);
    setEndPull(false);
    expect(commands).toEqual([{ game: 'endPullOn', args: [false] }]);

    // The replay, its page still on, presses it and the portal leaves the floor as it lay.
    setEndPull(true);
    commands.length = 0;
    const replay = atTheFall();
    replay.game.replayCommand({ game: 'endPullOn', args: [false] } as Command);
    expect(endPull()).toBe(false);
    replay.game.waitForPortal(1 / 60);
    expect(pulled.count).toBe(0);
  });
});
