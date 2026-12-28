// HOR-7678 (Discord): the Valkyries' portraits had no life bar, though since HOR-5200 each is a body monsters strike
// and D2 1.14's pettype.txt gives her type a bar (valkyrie: drawhp 1, icontype 1, one portrait each). summonsOut now
// carries each one's life from the Amazon's field. Her art loads as one blank frame, as tests/combatAudit2.valkyrie.test.ts.
import { Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build, castFor, castWorld } from './castWorld.ts';
import { valkyriesOut } from '../src/game/classes/amazon.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { summonsOut } from '../src/game/petPortraits.ts';
import { newPlayer } from '../src/game/player.ts';
import { bodiesOf } from '../src/game/summonBodies.ts';

vi.mock('pixi.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('pixi.js')>();
  // Her gold (amazon.ts gilded) is a filter, which wants a canvas.
  return { ...real, ColorMatrixFilter: class { matrix: number[] = []; } };
});
vi.mock('../src/game/classes/art.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/game/classes/art.ts')>();
  const sheet = { file: 'blank.png', directions: 1, framesPerDirection: 1, frameWidth: 1, frameHeight: 1, originX: 0, originY: 0 };
  return { ...real, classManifest: () => Promise.resolve({ amazon: { '1HT-NU': sheet, '1HT-RN': sheet, '1HT-A1': sheet, 'BOW-NU': sheet }, valkyrie: { DT: sheet } }) };
});
vi.mock('../src/game/sprites.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/game/sprites.ts')>();
  return { ...real, loadAnim: () => Promise.resolve({ frames: [[Texture.EMPTY]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.5 }) };
});

afterEach(() => vi.restoreAllMocks());

describe("the Valkyries' life under their portraits (HOR-7678)", () => {
  test('each standing Valkyrie is out with her life; a struck one with less; a fallen one not at all', async () => {
    const player = newPlayer('amazon', {} as HeroView);
    player.skillMods = { valkyrie: 'shieldmaidens' };
    const w = castWorld('amazon', [], player);
    // The first try starts her art loading (when no test before has); they come once it's in.
    castFor(w, build({ valkyrie: 8 }), 0.05);
    await new Promise((resolve) => setTimeout(resolve, 10));
    castFor(w, build({ valkyrie: 8 }), 2.5);
    expect(valkyriesOut(w)).toBe(3);

    const out = summonsOut(w).filter((s) => s.group === 'valkyrie');
    expect(out).toHaveLength(3);
    for (const v of out) {
      expect(v.maxLife).toBeGreaterThan(0);
      expect(v.life).toBe(v.maxLife);
    }

    // A blow on the first one's body (summonBodies.ts): her bar goes down by it.
    const [first] = bodiesOf(w);
    const whole = out[0].maxLife!;
    first.summoned!(w, whole / 4, true, 'physical', 'melee');
    const struck = summonsOut(w).filter((s) => s.group === 'valkyrie');
    expect(struck.map((v) => v.life! / v.maxLife!).sort()).toEqual([0.75, 1, 1]);

    // Spent, she falls (her sprite gone) and her portrait goes, though the field keeps her till the next cast.
    first.summoned!(w, whole, true, 'physical', 'melee');
    expect(valkyriesOut(w)).toBe(3);
    expect(summonsOut(w).filter((s) => s.group === 'valkyrie')).toHaveLength(2);
  });
});
