// Curses stack on a monster (HOR-1110, the user's call): each different curse holds at once, where D2 holds one, a new
// one replacing the last. Amplify Damage and Decrepify, one line, stay one or the other; one overlay shows at a time,
// each held curse's in turn, the newest laid first (HOR-5980).
import { describe, expect, test } from 'vitest';
import { Sprite, Texture } from 'pixi.js';
import { castWorld, dummy, SKILLS } from './castWorld.ts';
import { curse, isCursed, updateAfflictions } from '../src/game/afflictions.ts';
import { sumStates } from '../src/game/checksum.ts';
import { resistance } from '../src/game/combat.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { MissileAnim } from '../src/game/missiles.ts';
import type { World } from '../src/game/types.ts';

const DT = 1 / 60;

/** Plays `seconds` of the Necromancer's upkeep and the afflictions. */
function wait(world: World, seconds: number) {
  const update = kitFor('necromancer')!.update!;
  for (let t = 0; t < seconds; t += DT) {
    world.time += DT;
    update(world, DT);
    updateAfflictions(world, DT);
  }
}

/** A curse overlay's art, one frame of its own texture. */
function overlay(): MissileAnim {
  return { frames: [[new Texture()]], anchorX: 0.5, anchorY: 1, blend: 'normal', framesPerDirection: 1, fps: 25, directions: 1 } as unknown as MissileAnim;
}

describe('curses stack on a monster (HOR-1110)', () => {
  test('Weaken and Amplify Damage hold on one monster at once: its blows blunted and its physical resistance down', () => {
    const e = dummy(80, 0);
    const world = castWorld('necromancer', [e]);
    world.grid.insert(e);
    expect(SKILLS.weaken.cast(world, 1)).toBe(true);
    const blunted = e.might;
    expect(blunted).toBeLessThan(1);
    expect(SKILLS.amplifyDamage.cast(world, 1)).toBe(true);
    expect(e.might).toBeCloseTo(blunted, 9);
    expect(resistance(world, e, 'physical')).toBe(-100);
  });

  test('Decrepify replaces Amplify Damage, its line: one or the other, never both', () => {
    const e = dummy(80, 0);
    const world = castWorld('necromancer', [e]);
    world.grid.insert(e);
    SKILLS.amplifyDamage.cast(world, 1);
    expect(resistance(world, e, 'physical')).toBe(-100);
    SKILLS.decrepify.cast(world, 1);
    // Decrepify's own 50% off, not Amplify Damage's 100%, and slowed.
    expect(resistance(world, e, 'physical')).toBe(-50);
    expect(e.haste).toBeLessThan(1);
  });

  test("each curse runs out on its own clock: Weaken's lifts while Amplify Damage still holds", () => {
    const e = dummy(80, 0);
    const world = castWorld('necromancer', [e]);
    world.grid.insert(e);
    SKILLS.amplifyDamage.cast(world, 1);
    SKILLS.weaken.cast(world, 1);
    wait(world, 60);
    // Both gone after a minute, and the monster as it was.
    expect(e.might).toBeCloseTo(1, 9);
    expect(isCursed(world, e)).toBe(false);
  });

  test("Battle Cry's and Cloak of Shadows' guards add up, beside a Necromancer's curse (HOR-1065 moot)", () => {
    const e = dummy(60, 0);
    const world = castWorld('barbarian', [e]);
    world.grid.insert(e);
    // Gear's Amplify Damage, cast by the Necromancer's kit (gearSkills.ts).
    expect(SKILLS.amplifyDamage.cast(world, 1)).toBe(true);
    expect(SKILLS.battleCry.cast(world, 1)).toBe(true);
    const cry = (e.damageTaken ?? 1) - 1;
    expect(cry).toBeGreaterThan(0);
    curse(world, e, 0.2, 5, undefined, 'cloakOfShadows');
    expect(e.damageTaken).toBeCloseTo(1 + cry + 0.2, 9);
    expect(resistance(world, e, 'physical')).toBe(-100);
  });

  test('one overlay over its head at a time, the newest laid first, then each in turn a loop at a time (HOR-5980)', () => {
    const e = dummy(60, 0);
    const world = castWorld('necromancer', [e]);
    const [a, b] = [overlay(), overlay()];
    world.art.missiles.first = a;
    world.art.missiles.second = b;
    const sprites = () => world.layer.children.filter((c) => c instanceof Sprite) as Sprite[];
    const tick = () => {
      world.time += DT;
      updateAfflictions(world, DT);
    };
    curse(world, e, 0, 10, 'first');
    curse(world, e, 0, 2, 'second');
    updateAfflictions(world, DT);
    expect(sprites()).toHaveLength(1);
    expect(sprites()[0].texture).toBe(b.frames[0][0]);
    // Renewing the first doesn't cut the newest's turn short...
    curse(world, e, 0, 10, 'first');
    tick();
    expect(sprites()[0].texture).toBe(b.frames[0][0]);
    // ...but its loop played (one frame at 25 a second), the first takes its turn: before, only the newest ever showed.
    for (let t = 0; t < 0.05; t += DT) tick();
    expect(sprites()).toHaveLength(1);
    expect(sprites()[0].texture).toBe(a.frames[0][0]);
    // Once the second has ended, the first alone.
    for (let t = 0; t < 2.5; t += DT) tick();
    expect(sprites()).toHaveLength(1);
    expect(sprites()[0].texture).toBe(a.frames[0][0]);
  });
});

describe("a world's curses, as the checksum reads them (HOR-7457)", () => {
  test('come out the same whatever another world on the page laid before', () => {
    const states = (world: World) => JSON.stringify([...(sumStates(world).find(([name]) => name === 'curses')?.[1] as Map<unknown, { curses: Map<string, { laid: number }> }>).values()].map((a) => [...a.curses.values()].map((c) => c.laid)));
    const fresh = () => {
      const e = dummy(80, 0);
      const world = castWorld('necromancer', [e]);
      world.grid.insert(e);
      curse(world, e, 0.5, 5, undefined, 'one');
      curse(world, e, 0.5, 5, undefined, 'two');
      return world;
    };
    const first = states(fresh());
    // Another world's curses first (a run before on the page: the Training Ground, a hero switched in), then this one's.
    fresh();
    fresh();
    expect(states(fresh())).toBe(first);
  });
});
