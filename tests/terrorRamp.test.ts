// The Terror ladder's monster side (HOR-1140, HOR-1119): /players climbs one a tier from tier 2, so tiers 1-10 grow as
// tiers past 10 do and tier 11 is one more step; and a tier's act boss takes that /players for his life and damage as
// its other monsters do, so he climbs with his elites rather than falling behind them.
import { tierLifeCurve } from '../src/leaderboard/rules.ts';
import { Container, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import '../src/game/skills.ts';
import { castWorld } from './castWorld.ts';
import { ACT_LENGTH } from '../src/game/acts/index.ts';
import { BOSS_PLAYERS_FROM, BOSS_PLAYERS_PAST, CONTINUED_PLAYERS, D2_MAX_PLAYERS, playersAt, playersDamage, playersLife, tierBossPlayers, tierPlayersTop } from '../src/game/difficulty.ts';
import { levelRatio } from '../src/game/monlvl.ts';
import { tierBossLevel, tierLevel, tierRun } from '../src/game/terror.ts';
import type { World } from '../src/game/types.ts';

// No D2 data here: the stand-in monsters, given a Hell monster level so a tier sets them to its own (terror.ts tierScale).
const OWN = 80;
vi.mock('../src/game/bestiary.ts', async (original) => {
  const real = await original<typeof import('../src/game/bestiary.ts')>();
  return { ...real, monsterType: (id: string) => ({ ...real.monsterType(id), level: 40, hardLevel: OWN }) };
});
const { spawnEnemy } = await import('../src/game/enemies.ts');

/** A Hell world in act `act`'s boss fight, on tier `tier` (or a run continued past Baal without one). */
function world(tier: number | null, act = 0) {
  const w = castWorld('sorceress', []);
  return Object.assign(w, {
    difficulty: 'hell',
    pastBaal: 2,
    act,
    time: 5000 + ACT_LENGTH,
    actStart: 5000,
    terror: tier === null ? null : tierRun(tier, []),
    layer: new Container(),
    monsters: { anims: () => null, hold() {} },
    art: { ...w.art, enemies: new Proxy({}, { get: () => Texture.EMPTY }), anims: {}, standIns() {} },
  }) as unknown as World;
}

const spawn = (tier: number | null, rank: 'actBoss' | 'champion' | 'normal', act = 0) => spawnEnemy(world(tier, act), 'zombie', 0, 0, { rank });

/** A tier's ordinary monster's life and damage over tier 1's: /players and monlvl.txt's Hell columns. */
const lifeAt = (tier: number) => (playersLife(tierPlayersTop(tier)) / playersLife(tierPlayersTop(1))) * levelRatio('hell', 'hp', tierLevel(1), tierLevel(tier));

describe("the tiers' /players climb (HOR-1140)", () => {
  test("D2's 8 at tier 1, a continued run's, then one more a tier from tier 2, past 10 as before it", () => {
    expect([1, 2, 3, 4, 10, 11, 12, 20].map(tierPlayersTop)).toEqual([8, 9, 10, 11, 17, 18, 19, 27]);
    expect(tierPlayersTop(1)).toBe(CONTINUED_PLAYERS);
    expect(tierPlayersTop(1)).toBe(D2_MAX_PLAYERS);
    for (const tier of [1, 5, 11]) expect(playersAt({ difficulty: 'hell', time: 1000, actStart: 1000, pastBaal: 2, terror: tierRun(tier) })).toBe(tierPlayersTop(tier));
  });

  test('every tier from 2 to 20 adds at least 5% life and 2% damage; tier 11 is one step past 10, no jump', () => {
    const steps = [];
    for (let tier = 2; tier <= 20; tier++) {
      const life = lifeAt(tier) / lifeAt(tier - 1);
      const damage =
        (playersDamage('hell', tierPlayersTop(tier)) / playersDamage('hell', tierPlayersTop(tier - 1))) * levelRatio('hell', 'damage', tierLevel(tier - 1), tierLevel(tier));
      steps.push(life);
      expect(life, `tier ${tier}`).toBeGreaterThan(1.05);
      expect(damage, `tier ${tier}`).toBeGreaterThan(1.02);
    }
    // Before, tiers 2-10 added 1-2% life each and tier 11 12%. Now tier 11's step sits between its neighbours'.
    const [nine, ten, eleven] = [steps[7], steps[8], steps[9]];
    expect(ten).toBeLessThanOrEqual(nine + 0.01);
    expect(eleven).toBeLessThanOrEqual(ten + 0.01);
    // Tier 10's monsters about twice tier 1's life (it was +17%).
    expect(lifeAt(10)).toBeGreaterThan(2);
  });
});

describe("a tier's act boss takes its /players (HOR-1119)", () => {
  test('his life and damage climb from tier 1 to tier 20 as his elites do (he was ×1.43 to their ×2.9)', () => {
    const [boss1, boss20, elite1, elite20] = [spawn(1, 'actBoss'), spawn(20, 'actBoss'), spawn(1, 'champion'), spawn(20, 'champion')];
    const bossLife = boss20.maxLife / boss1.maxLife;
    const eliteLife = elite20.maxLife / elite1.maxLife;
    // His level stands 3 over theirs (tierBossLevel), the rest is the same /players.
    const levels = levelRatio('hell', 'hp', tierBossLevel(1), tierBossLevel(20)) / levelRatio('hell', 'hp', tierLevel(1), tierLevel(20));
    expect(bossLife).toBeCloseTo(eliteLife * levels, 6);
    expect(bossLife).toBeGreaterThan(0.95 * eliteLife);
    expect(boss20.might / boss1.might).toBeCloseTo((elite20.might / elite1.might) * (levelRatio('hell', 'damage', tierBossLevel(1), tierBossLevel(20)) / levelRatio('hell', 'damage', tierLevel(1), tierLevel(20))), 6);
    // D2's /players 27 over 8 in both.
    expect(boss20.toughness / boss1.toughness).toBeCloseTo(playersLife(27) / playersLife(8), 10);
  });

  test('on tier 1 he hits for /players 8, as his elites; his experience takes none of it', () => {
    const boss = spawn(1, 'actBoss');
    expect(boss.toughness).toBe(playersLife(8));
    const off = spawnEnemy(Object.assign(world(1), { terror: null }), 'zombie', 0, 0, { rank: 'actBoss' });
    // Off a tier the same boss neither takes /players' life nor its damage.
    expect(off.toughness).not.toBe(playersLife(8));
    const xp20 = spawn(20, 'actBoss').xp / boss.xp;
    expect(xp20).toBeCloseTo(levelRatio('hell', 'xp', tierBossLevel(1), tierBossLevel(20)), 6);
  });

  test("off a tier nothing changes: a continued Hell's act boss keeps his toughening by the acts' clocks, his field /players 8", () => {
    for (const act of [0, 4]) {
      const boss = spawn(null, 'actBoss', act);
      expect(boss.toughness).toBeCloseTo(1 + ((act + 1) * ACT_LENGTH) / 200, 10);
      expect(spawn(null, 'normal', act).toughness).toBe(playersLife(CONTINUED_PLAYERS));
    }
  });
});

// HOR-8136: his level was no lever past monlvl.txt's 99 (a level adds 0.7% of a tier-100 monster's life), so he fell in
// 2-14 s to every hero at every depth. Past tier 100 his life counts BOSS_PLAYERS_PAST players more a tier; his damage,
// his elites' and his horde's stay the tier's.
describe("past tier 100 a tier's act boss counts players of his own for his life (HOR-8136)", () => {
  test('the same to tier 100, then ×4.4 his old life at 200, ×5.5 at 300, ×6.5 at 500 and ×6.9 at 700', () => {
    for (const tier of [1, 50, BOSS_PLAYERS_FROM]) expect(tierBossPlayers(tier)).toBe(tierPlayersTop(tier));
    expect(tierBossPlayers(700)).toBe(tierPlayersTop(700) + BOSS_PLAYERS_PAST * 600);
    const times = [200, 300, 500, 700].map((t) => Math.round((10 * playersLife(tierBossPlayers(t))) / playersLife(tierPlayersTop(t))) / 10);
    expect(times).toEqual([4.4, 5.5, 6.5, 6.9]);
  });

  test("his life takes them, his damage and experience don't; his elites and horde are as they were", () => {
    // Each also takes the tier curve over D2's tables past T266 (HOR-8337, rules.ts tierLifeCurve: 1 to T266, so at 100).
    for (const tier of [100, 300, 700]) {
      const [boss, elite, monster] = [spawn(tier, 'actBoss'), spawn(tier, 'champion'), spawn(tier, 'normal')];
      expect(boss.toughness).toBeCloseTo(playersLife(tierBossPlayers(tier)) * tierLifeCurve(tier), 10);
      expect(elite.toughness).toBeCloseTo(playersLife(tierPlayersTop(tier)) * tierLifeCurve(tier), 10);
      expect(monster.toughness).toBeCloseTo(playersLife(tierPlayersTop(tier)) * tierLifeCurve(tier), 10);
    }
    const [boss100, boss700, elite100, elite700] = [spawn(100, 'actBoss'), spawn(700, 'actBoss'), spawn(100, 'champion'), spawn(700, 'champion')];
    const levels = (stat: 'hp' | 'damage') => levelRatio('hell', stat, tierBossLevel(100), tierBossLevel(700)) / levelRatio('hell', stat, tierLevel(100), tierLevel(700));
    expect(boss700.maxLife / boss100.maxLife).toBeCloseTo((elite700.maxLife / elite100.maxLife) * levels('hp') * (playersLife(tierBossPlayers(700)) / playersLife(tierPlayersTop(700))), 6);
    expect(boss700.might / boss100.might).toBeCloseTo((elite700.might / elite100.might) * levels('damage'), 6);
    expect(boss700.xp / boss100.xp).toBeCloseTo(levelRatio('hell', 'xp', tierBossLevel(100), tierBossLevel(700)), 6);
  });
});
