// HOR-406: the Diablo Clone's numbers are a tier's act boss's (enemies.ts statsAs), in a super unique's rank, so his
// death clears nothing; his own tier level (tierLevel) raises them as a tier's would. On the stand-in monsters, as
// terrorRamp.test.ts plays them.
import { Container, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import '../src/game/skills.ts';
import { castWorld } from './castWorld.ts';
import { ACT_LENGTH } from '../src/game/acts/index.ts';
import { tierBossLevel, tierRun } from '../src/game/terror.ts';
import type { World } from '../src/game/types.ts';

vi.mock('../src/game/bestiary.ts', async (original) => {
  const real = await original<typeof import('../src/game/bestiary.ts')>();
  return { ...real, monsterType: (id: string) => ({ ...real.monsterType(id), level: 40, hardLevel: 80 }) };
});
const { spawnEnemy } = await import('../src/game/enemies.ts');

/** A Hell world of Act I on tier 10. */
function world() {
  const w = castWorld('sorceress', []);
  return Object.assign(w, {
    difficulty: 'hell',
    pastBaal: 2,
    act: 0,
    time: 5000 + ACT_LENGTH,
    actStart: 5000,
    terror: tierRun(10, []),
    layer: new Container(),
    monsters: { anims: () => null, hold() {} },
    art: { ...w.art, enemies: new Proxy({}, { get: () => Texture.EMPTY }), anims: {}, standIns() {} },
  }) as unknown as World;
}

describe("the Clone's numbers (HOR-406)", () => {
  test("an act boss's life and might, in a super unique's rank", () => {
    const boss = spawnEnemy(world(), 'zombie', 0, 0, { rank: 'actBoss' });
    const clone = spawnEnemy(world(), 'zombie', 0, 0, { rank: 'boss', statsAs: 'actBoss' });
    expect(clone.rank).toBe('boss');
    expect(clone.maxLife).toBeCloseTo(boss.maxLife, 6);
    expect(clone.might).toBeCloseTo(boss.might, 6);
    // A super unique's own are other numbers.
    expect(spawnEnemy(world(), 'zombie', 0, 0, { rank: 'boss' }).maxLife).not.toBeCloseTo(boss.maxLife, 0);
  });

  test("his own tier level over the boss's raises them, as a deeper tier's would", () => {
    const at = (tierLevel?: number) => spawnEnemy(world(), 'zombie', 0, 0, { rank: 'boss', statsAs: 'actBoss', ...(tierLevel && { tierLevel }) });
    expect(at(tierBossLevel(10)).maxLife).toBeCloseTo(at().maxLife, 6);
    expect(at(110).maxLife).toBeGreaterThan(at().maxLife);
  });
});
