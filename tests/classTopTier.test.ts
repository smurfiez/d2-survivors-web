// HOR-8311 (Discord #suggestion, 26 Nov: a class's leaderboard should open on its own top tier, not an empty one): the
// camp's book opens Terror on its class's highest tier with a run, and a class picked jumps to its own; the website's
// class chips do the same. The server's side, each tier's classes in the kept picker, is in online/test/boards.test.ts.
import { describe, expect, test, vi } from 'vitest';
import { classTopTier, type TiersResponse } from '../src/leaderboard/api.ts';
import type { LbClass } from '../src/leaderboard/rules.ts';
import { LeaderboardScreen } from '../src/game/leaderboardScreen.ts';
import type { Save } from '../src/game/meta.ts';

const tier = (n: number, best: LbClass, classes?: LbClass[]): TiersResponse['tiers'][number] => ({ tier: n, runs: 3, players: 2, best: { time: 600, name: null, class: best }, ...(classes && { classes }) });

/** Barbarians to 400, Necromancers to 175, the 175's best a Barbarian's. */
const TIERS: TiersResponse = { highest: 400, tiers: [tier(150, 'necromancer', ['barbarian', 'necromancer']), tier(175, 'barbarian', ['barbarian', 'necromancer']), tier(400, 'barbarian', ['barbarian'])] };

describe("a class's highest tier", () => {
  test('the highest tier where the class has a run; All, or a class with none, the highest overall', () => {
    expect(classTopTier(TIERS, 'necromancer')).toBe(175);
    expect(classTopTier(TIERS, 'barbarian')).toBe(400);
    expect(classTopTier(TIERS, null)).toBe(400);
    expect(classTopTier(TIERS, 'amazon')).toBe(400);
    expect(classTopTier({ highest: 0, tiers: [] }, 'necromancer')).toBe(0);
  });

  test("a server before it, with no classes: the highest tier whose best is the class's, which holds a run of it", () => {
    const old: TiersResponse = { ...TIERS, tiers: TIERS.tiers.map(({ classes: _, ...t }) => t) };
    expect(classTopTier(old, 'necromancer')).toBe(150);
    expect(classTopTier(old, 'barbarian')).toBe(400);
  });
});

describe("the camp's book opens on the class's highest tier", () => {
  function book(hero: LbClass, tiers: TiersResponse = TIERS) {
    const asked: string[] = [];
    const screen = new LeaderboardScreen(
      {
        save: () => ({ mode: undefined }) as unknown as Save,
        writeSave: () => {},
        show: () => ({ redraw: () => {}, open: () => true, close: () => {} }),
        inspect: () => {},
        closed: () => {},
        heroClass: () => hero,
        online: {
          get: async <T,>(path: string) => {
            asked.push(path);
            return (path.startsWith('/tiers') ? tiers : { board: path, total: 0, rows: [] }) as T;
          },
          me: async () => null,
          name: () => null,
          rename: async () => {},
        },
      },
      { background: 'x', tab: ['a', 'b'] },
    );
    const pick = (cls: LbClass | null) => (screen as unknown as { actions(): { cls(c: LbClass | null): void; tier(t: number): void } }).actions().cls(cls);
    const tierTo = (t: number) => (screen as unknown as { actions(): { tier(t: number): void } }).actions().tier(t);
    return { screen, asked, pick, tierTo };
  }

  test("a Necromancer's book opens on his class's 175, not the Barbarians' 400", async () => {
    const { screen, asked } = book('necromancer');
    expect(screen.open()).toBe(true);
    await vi.waitFor(() => expect(asked).toContain('/boards/tier-175?class=necromancer'));
    expect(asked.filter((p) => p.includes('tier-400'))).toEqual([]);
  });

  test('a class picked jumps to its own highest tier, and All to the highest overall', async () => {
    const { screen, asked, pick } = book('necromancer');
    screen.open();
    await vi.waitFor(() => expect(asked).toContain('/boards/tier-175?class=necromancer'));
    pick('barbarian');
    await vi.waitFor(() => expect(asked).toContain('/boards/tier-400?class=barbarian'));
    pick(null);
    await vi.waitFor(() => expect(asked).toContain('/boards/tier-400'));
    pick('necromancer');
    expect(asked.filter((p) => p === '/boards/tier-175?class=necromancer')).toHaveLength(1);
  });

  test("a fresh stay opens on the hero's class's highest again, wherever the last one was left", async () => {
    const { screen, asked, tierTo } = book('necromancer');
    screen.open();
    await vi.waitFor(() => expect(asked).toContain('/boards/tier-175?class=necromancer'));
    tierTo(150);
    await vi.waitFor(() => expect(asked).toContain('/boards/tier-150?class=necromancer'));
    asked.length = 0;
    screen.open();
    await vi.waitFor(() => expect(asked).toContain('/boards/tier-175?class=necromancer'));
  });
});
