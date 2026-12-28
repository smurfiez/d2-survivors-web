// The simulation's random numbers (HOR-1647, src/game/simRandom.ts): lockstep co-op needs every machine to draw the same
// ones, so nothing that plays may call the browser's own Math.random. Only the files below may, each for a reason: what
// they draw is only heard or seen, never kept by the simulation.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import type { Item } from '../src/game/items.ts';
import { enterRun, newRunIds, runIdOf } from '../src/game/runIds.ts';
import { found } from './simCode.ts';

const GAME = fileURLToPath(new URL('../src/game', import.meta.url));

/** Paths under src/game (a folder ends in /) that may draw from Math.random, and why. */
const ALLOWED: Record<string, string> = {
  'cosmeticRandom.ts': "the browser's own generator, for what is only heard or seen (and an item's save id)",
  'audio.ts': 'sounds: which variant plays and its pitch',
  'lighting.ts': "lights' flicker",
  'critters.ts': "D2's critters, the client's show alone: nothing hits them and they give nothing",
  'frontend/': 'the menus and screens around a run',
  'hud.ts': 'the HUD, drawn from the world, never writing to it',
  'd2hud.ts': "D2's control panel, drawn from the world, never writing to it",
};

describe('the simulation draws its own numbers (HOR-1647)', () => {
  test('no Math.random in simulation code: it draws simRandom, or cosmeticRandom for what is only heard or seen', () => {
    expect(found(GAME, /\bMath\.random\b/, ALLOWED)).toEqual([]);
  });

  test('every path the allowlist names is there, with its reason', () => {
    for (const [path, why] of Object.entries(ALLOWED)) {
      expect(existsSync(`${GAME}/${path}`), path).toBe(true);
      expect(why.length, path).toBeGreaterThan(0);
    }
  });

  test("an item gets the next run id as it enters the run, and keeps it; the save's id is untouched", () => {
    const world = { runIds: newRunIds() };
    const item = (id: string): Item => ({ id, base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 0, mods: [] });
    const a = item('a');
    const b = item('b');
    expect(enterRun(world, a)).toBe(1);
    expect(enterRun(world, b)).toBe(2);
    expect(enterRun(world, a)).toBe(1);
    expect(runIdOf(world, b)).toBe(2);
    expect(runIdOf(world, item('c'))).toBeUndefined();
    expect(a).not.toHaveProperty('runId');
    expect(JSON.stringify(a)).toBe(JSON.stringify(item('a')));
  });
});
