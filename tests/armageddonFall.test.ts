// HOR-3206 (desktop, Druid): Armageddon's meteors came down from the upper left, where Lord of Destruction's come from the
// upper right. Its tail (missiles.json armageddontail, armageddon_fire.dcc) is drawn one way only, its rock low on the
// frame's left (origin 22, 127 of 74 × 137) and its flame trailing up and to the right: a rock falling from the upper right
// toward the lower left. Ours flew the other way under it, the flame trailing ahead of the rock.
import { describe, expect, test, vi } from 'vitest';

const spawned: { name: string; x: number; y: number; vx: number; vy: number }[] = [];
vi.mock('../src/game/effects.ts', async (actual) => {
  const real = await actual<typeof import('../src/game/effects.ts')>();
  return {
    ...real,
    spawnMissile: (...args: Parameters<typeof real.spawnMissile>) => {
      const [, name, x, y, o] = args;
      spawned.push({ name, x, y, vx: o?.vx ?? 0, vy: o?.vy ?? 0 });
      return real.spawnMissile(...args);
    },
  };
});
const { build, castFor, castWorld, dummy } = await import('./castWorld.ts');

describe("Armageddon's rocks fall from the upper right, along their tail (HOR-3206)", () => {
  test('each rock and its tail start up and to the right of where they land, and fly down and to the left', () => {
    const world = castWorld('druid', [dummy(120, 0), dummy(-80, 40), dummy(60, -60)]);
    castFor(world, build({ armageddon: 1 }), 3);
    const rocks = spawned.filter((s) => s.name === 'armageddonrock' || s.name === 'armageddontail');
    expect(rocks.length).toBeGreaterThan(4);
    for (const r of rocks) {
      expect(r.vx).toBeLessThan(0);
      expect(r.vy).toBeGreaterThan(0);
      // Along the tail's own slant: 52 across for 127 up (its frame, from the rock to the flame's tip).
      expect(-r.vx / r.vy).toBeCloseTo(52 / 127, 2);
    }
  });
});
