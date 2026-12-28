// HOR-8250: an Amazon wearing Peace summoned Valkyrie after Valkyrie (a Korean beta report, Terror 42). Peace's Level 15
// Valkyrie (charge:valkyrie:15) casts D2's skill with none of her options (HOR-5261), and her Valkyrie's option
// (Shieldmaidens, Huntress) sends the Valkyries out back for new ones when it differs from theirs (HOR-2581: a change in
// the skill window is hers at once). So each of Peace's casts sent hers back for one plain Valkyrie, and her own next
// cast sent that one back for hers: a new arrival every couple of seconds for the whole run. D2 keeps one Valkyrie out
// (skills.txt valkyrie petmax 1): an item's cast while one stands adds none and sends none back.
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { valkyriesStanding } from '../src/game/classes/amazon.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import type { World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { build, castFor, castWorld, dummy } from './castWorld.ts';

// She's only summoned once her art is in (amazon.ts loadLooks): her sheets load as one blank frame each, as in
// combatAudit2.valkyrie.test.ts.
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

void SKILLS;
const DT = 1 / 60;
/** A Valkyrie's sprite: the only one drawn in her gold (amazon.ts gilded). */
const isValkyrie = (c: unknown) => !!(c as { filters?: { matrix?: unknown }[] | null }).filters?.[0]?.matrix;
const PEACE = { 'charge:valkyrie:15': 30 };

/**
 * An Amazon with Valkyrie at `level` (0: not learned), her option `mod` on it, wearing `gear`, as a run plays her: the
 * world, and how many Valkyries have been summoned so far.
 */
async function amazon(gear: Record<string, number>, mod: string | null, level = 8) {
  const world = castWorld('amazon', [dummy(60, 0)]);
  world.player.gearSkills = gear;
  if (mod) world.player.skillMods = { valkyrie: mod };
  const summoned = { n: 0 };
  const add = world.layer.addChild.bind(world.layer);
  world.layer.addChild = ((...children: Parameters<typeof add>) => {
    for (const c of children) if (isValkyrie(c)) summoned.n++;
    return add(...children);
  }) as typeof add;
  const learned = build(level ? { valkyrie: level } : {});
  const play = (seconds: number) =>
    castFor(world, learned, seconds, (w: World) => {
      syncPassives(w.player, {});
      updateGearSkills(w, DT);
    });
  // Her looks load as her class's field opens (amazon.ts loadLooks): a cast waits for them, as a run's first does.
  play(DT);
  await new Promise((resolve) => setTimeout(resolve, 10));
  return { world, summoned, play };
}

describe("Peace's Valkyrie beside the Amazon's own (HOR-8250)", () => {
  test.each([
    ['no option', null, 1],
    ['Shieldmaidens', 'shieldmaidens', 3],
    ['Lure', 'lure', 1],
  ] as const)('with %s on hers and Peace worn, her Valkyries come and stay: no arrival after the first casts', async (_name, mod, count) => {
    const { world, summoned, play } = await amazon(PEACE, mod);
    play(3);
    expect(valkyriesStanding(world)).toHaveLength(count);
    const settled = summoned.n;
    // Peace's charge and her skill each cast every couple of seconds: none of them sends the ones out back.
    play(12);
    expect(summoned.n - settled).toBe(0);
    expect(valkyriesStanding(world)).toHaveLength(count);
  });

  test("Peace's Valkyrie on an Amazon without the skill comes once and stays", async () => {
    const { world, summoned, play } = await amazon(PEACE, null, 0);
    play(12);
    expect(summoned.n).toBe(1);
    expect(valkyriesStanding(world)).toHaveLength(1);
  });

  test("one fallen, Peace's next cast brings her back", async () => {
    const { world, summoned, play } = await amazon(PEACE, null, 0);
    play(1);
    expect(summoned.n).toBe(1);
    world.layer.children.find((c) => isValkyrie(c) && !c.destroyed)!.destroy();
    play(3);
    expect(summoned.n).toBe(2);
    expect(valkyriesStanding(world)).toHaveLength(1);
  });

  test('her option turned on in the skill window still sends the ones out back for its own (HOR-2581)', async () => {
    const { world, play } = await amazon(PEACE, null);
    play(3);
    expect(valkyriesStanding(world)).toHaveLength(1);
    world.player.skillMods = { valkyrie: 'shieldmaidens' };
    play(3);
    expect(valkyriesStanding(world)).toHaveLength(3);
  });
});
