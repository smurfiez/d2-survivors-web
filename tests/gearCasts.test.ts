// HOR-4539: gear's Teleport (Enigma's) on another class's hero carries her to the thickest pack, never away from the
// monsters she fights; the Sorceress's own still blinks her clear of a crowd. And every skill gear casts on its own
// shows on the skill strip, where the player rests it (gearRest.ts).
import { describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { gearCasts, updateGearSkills } from '../src/game/gearSkills.ts';
import { gearRested, readGearRested, toggleGearRest } from '../src/game/gearRest.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Enemy, World } from '../src/game/types.ts';

function world(cls: ClassName, enemies: Enemy[]): World {
  const w = castWorld(cls, enemies);
  for (const e of enemies) w.grid.insert(e);
  w.player.x = w.player.y = 0;
  w.player.stillFor = Infinity;
  return w;
}

/** A pack of `n` round (x, y). */
const pack = (x: number, y: number, n: number) => Array.from({ length: n }, (_, i) => dummy(x + (i % 3) * 20, y + Math.floor(i / 3) * 20));

const cast = (w: World) => SKILLS.teleport.cast(w, 1);
const from = (w: World, x: number, y: number) => Math.hypot(w.player.x - x, w.player.y - y);

describe("another class's Teleport, from gear", () => {
  test('standing, it blinks her beside the thickest pack in reach, not the stray one nearer', () => {
    const w = world('barbarian', [dummy(-150, 0), ...pack(200, 0, 9)]);
    expect(cast(w)).toBe(true);
    expect(from(w, 200, 0)).toBeLessThan(50);
  });

  test('a crowd round her: she stays and fights', () => {
    const w = world('paladin', pack(30, 0, 6));
    expect(cast(w)).toBe(false);
    expect([w.player.x, w.player.y]).toEqual([0, 0]);
  });

  test('running, only to a pack ahead of her, never back into the one behind', () => {
    const w = world('druid', pack(-200, 0, 9));
    Object.assign(w.player, { stillFor: 0, steerX: 1, steerY: 0 });
    expect(cast(w)).toBe(false);
    w.enemies.push(dummy(220, 0));
    w.grid.insert(w.enemies.at(-1)!);
    expect(cast(w)).toBe(true);
    expect(w.player.x).toBeGreaterThan(150);
  });

  test('nothing in reach, nothing cast', () => {
    expect(cast(world('barbarian', [dummy(900, 0)]))).toBe(false);
  });
});

test("the Sorceress's own Teleport still blinks her away from a crowd", () => {
  const w = world('sorceress', pack(30, 0, 6));
  expect(cast(w)).toBe(true);
  expect(from(w, 50, 10)).toBeGreaterThan(150);
});

describe("the skills gear casts, on the skill strip and rested there (HOR-4539)", () => {
  const DT = 1 / 60;
  const run = (w: World, seconds: number) => castFor(w, build({}), seconds, (x) => void updateGearSkills(x, DT));

  test("Enigma's Teleport shows at its level with her +all skills, and a charge beside it", () => {
    const w = world('barbarian', []);
    w.player.gearSkills = { 'oskill:teleport': 1, 'charge:frostNova': 20 };
    w.player.allSkills = 2;
    const casts = gearCasts(w);
    expect(casts.map((c) => c.id).sort()).toEqual(['frostNova', 'teleport']);
    expect(casts.find((c) => c.id === 'teleport')).toMatchObject({ bonus: 2, rested: false });
  });

  test('a rested one casts nothing; taken up again, it casts', () => {
    const cast = vi.spyOn(SKILLS.teleport, 'cast').mockImplementation(() => true);
    const w = world('paladin', []);
    w.player.gearSkills = { 'oskill:teleport': 1 };
    w.player.restedGear = ['teleport'];
    run(w, 2);
    expect(cast).not.toHaveBeenCalled();
    expect(gearCasts(w)[0].rested).toBe(true);
    w.player.restedGear = [];
    run(w, 0.1);
    expect(cast).toHaveBeenCalled();
    cast.mockRestore();
  });

  test('the save keeps it by class, and reads back only what makes sense', () => {
    const save: { gearRested?: Partial<Record<ClassName, string[]>> } = {};
    expect(toggleGearRest(save, 'barbarian', 'teleport')).toBe(true);
    expect(gearRested(save, 'barbarian')).toEqual(['teleport']);
    expect(gearRested(save, 'druid')).toEqual([]);
    expect(toggleGearRest(save, 'barbarian', 'teleport')).toBe(false);
    expect(save).toEqual({});
    expect(readGearRested({ paladin: ['teleport', 'teleport', 7], nobody: ['teleport'] }, ['paladin'])).toEqual({ paladin: ['teleport'] });
    expect(readGearRested('x', ['paladin'])).toBeUndefined();
  });
});

test("her own class's skill the gear gives unlearned shows at its level, and leaves the row once she learns it (HOR-4537)", () => {
  const w = world('sorceress', []);
  w.player.skillLevels = { fireBall: 3 };
  w.player.gearSkills = { 'oskill:teleport': 1 };
  expect(gearCasts(w).find((c) => c.id === 'fireBall')).toMatchObject({ level: 3, lent: false });
  w.held = [{ id: 'fireBall', level: 1, cooldown: 0 } as never];
  expect(gearCasts(w).find((c) => c.id === 'fireBall')).toBeUndefined();
});
