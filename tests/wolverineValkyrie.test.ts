// HOR-6161: gear's Heart of Wolverine lifts the Amazon's Valkyrie too. She is a companions.ts ally, not a minions.ts
// summon, and took none of it while her mistress's minions did; D2's Wolverine Aura reaches every allied monster
// (skills.txt aurafilter 65795). She's only summoned once her art is in (amazon.ts loadLooks), so her sheets load here as
// one blank frame each, as in tests/combatAudit2.valkyrie.test.ts.
import { Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { drawFrom } from './random.ts';
import { gearSpiritBoon } from '../src/game/classes/druid.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { syncPassives } from '../src/game/upgrades.ts';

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

const DT = 1 / 60;

/** What her Valkyrie's thrusts deal a monster of 1e7 life over 4 s, the hero wearing `gear`. */
async function thrusts(gear: Record<string, number>) {
  const player = newPlayer('amazon', {} as HeroView);
  player.gearSkills = { ...gear };
  const e = dummy(60, 0);
  const w = castWorld('amazon', [e], player);
  const learned = build({ valkyrie: 8 });
  const frame = () => {
    syncPassives(player, {});
    updateGearSkills(w, DT);
  };
  // The first try starts her art loading; she comes once it's in.
  castFor(w, learned, 0.05, frame);
  await new Promise((resolve) => setTimeout(resolve, 10));
  // The game's draws (simRandom.ts) held at 0.5, as Math.random was before the simulation drew its own (HOR-1647).
  drawFrom(Math.random).mockReturnValue(0.5);
  castFor(w, learned, 4, frame);
  const total = e.hits.reduce((a, b) => a + b, 0);
  expect(total).toBeGreaterThan(0);
  return total;
}

describe("gear's Heart of Wolverine on the Valkyrie (HOR-6161)", () => {
  test("her thrusts rise by the ring's +% damage, as her mistress's minions' blows do", async () => {
    const heart = gearSpiritBoon('heartOfWolverine', 5).damage;
    expect(heart).toBeGreaterThan(0.4);
    expect((await thrusts({ 'charge:heartOfWolverine:5': 13 })) / (await thrusts({}))).toBeCloseTo(1 + heart, 6);
  });
});
