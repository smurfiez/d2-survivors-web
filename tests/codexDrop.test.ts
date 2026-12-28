// HOR-2581: the Horadric Codex's drop (codexDrop.ts): its chance by rank, Magic Find's diminishing returns, bad luck's
// rise, one a run, and the pace the design asks of it (docs/design/2026-10-23-skill-modifiers.md).
import { describe, expect, test } from 'vitest';
import { CODEX_LUCK_MOST, codexChance, codexLuck, codexMagicFind, rollCodex } from '../src/game/codexDrop.ts';
import { pickupMark } from '../src/game/automap.ts';
import { codexItem, isBound, isCodex, readQuestItem } from '../src/game/questItems.ts';
import type { Enemy, Pickup, World } from '../src/game/types.ts';

const monster = (rank: Enemy['rank'], summoned = false) => ({ rank, summoned }) as Enemy;

describe('the Horadric Codex', () => {
  test("Magic Find raises it as D2's does a unique's, with diminishing returns", () => {
    expect(codexMagicFind(0)).toBe(1);
    expect(codexMagicFind(250)).toBeCloseTo(2.25);
    // Four times the Magic Find, well under four times the gain.
    expect(codexMagicFind(1000) - 1).toBeLessThan(2 * (codexMagicFind(250) - 1));
  });

  test('each run without one raises the next a little, up to a cap', () => {
    expect(codexLuck(0)).toBe(1);
    expect(codexLuck(1)).toBeGreaterThan(1);
    expect(codexLuck(1)).toBeLessThan(1.2);
    expect(codexLuck(1000)).toBe(CODEX_LUCK_MOST);
  });

  test('an act boss is likelier than a unique, and a unique than a champion; a plain monster never', () => {
    expect(codexChance('actBoss', 0, 0)).toBeGreaterThan(codexChance('boss', 0, 0));
    expect(codexChance('boss', 0, 0)).toBeGreaterThan(codexChance('champion', 0, 0));
    expect(codexChance('normal', 300, 50)).toBe(0);
  });

  test('one a run, never from a summoned monster, and none outside a run', () => {
    let found = 0;
    const world = { codex: { dry: 0, found: false, onFound: () => found++ } } as unknown as World;
    const always = () => 0;
    expect(rollCodex({} as World, monster('actBoss'), 0, always)).toBe(false);
    expect(rollCodex(world, monster('actBoss', true), 0, always)).toBe(false);
    expect(rollCodex(world, monster('actBoss'), 0, always)).toBe(true);
    expect(rollCodex(world, monster('actBoss'), 0, always)).toBe(false);
    expect(found).toBe(1);
  });

  test('at no Magic Find, the first comes within the first handful of runs', () => {
    // A run's elites as the acts script them, about: 5 act bosses, a dozen uniques, twenty champions.
    const kills: Enemy['rank'][] = [...Array(5).fill('actBoss'), ...Array(12).fill('boss'), ...Array(20).fill('champion')];
    const firstRun = (seed: number) => {
      let s = seed;
      const random = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
      for (let run = 1; run < 500; run++) {
        const world = { codex: { dry: run - 1, found: false } } as unknown as World;
        if (kills.some((rank) => rollCodex(world, monster(rank), 0, random))) return run;
      }
      return 500;
    };
    const runs = Array.from({ length: 400 }, (_, i) => firstRun(i + 1)).sort((a, b) => a - b);
    const median = runs[runs.length >> 1];
    expect(median).toBeGreaterThanOrEqual(3);
    expect(median).toBeLessThanOrEqual(8);
  });

  test("is any hero's: unbound, and read back from a save as the game makes it", () => {
    const codex = codexItem();
    expect(isCodex(codex)).toBe(true);
    expect(isBound(codex)).toBe(false);
    expect(readQuestItem({ ...codex })).toEqual(codex);
  });

  test('the automap marks it apart from unique gear', () => {
    expect(pickupMark({ kind: 'item', dead: false, item: codexItem() } as unknown as Pickup)).toBe('codexItem');
  });
});
