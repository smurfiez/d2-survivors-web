// HOR-5930: a bow Amazon's life read "NaN / 3669", her only heal Marrowwalk's Life Tap. A NaN life never falls to 0,
// so she couldn't die. A NaN hit on a monster left it at NaN life (it never dies either), and Life Tap's heal off it
// gave her the NaN; a NaN blow on her did it at once. Such a hit is dropped now and named for the frame's guard, Life
// Tap heals nothing off a NaN, and a life left NaN anyway goes back to what it last was before the draw (finite.ts).
import { drawFrom } from './random.ts';
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { damageEnemy, takeHit } from '../src/game/combat.ts';
import { runTimers } from '../src/game/effects.ts';
import { keepFinite } from '../src/game/finite.ts';
import { kitFor } from '../src/game/classes/index.ts';

const DT = 1 / 60;

describe('a hit that comes out NaN (HOR-5930)', () => {
  test("is dropped on a monster, its life kept, and the skill that dealt it named for the frame's guard", () => {
    const e = dummy(120, 0);
    const world = castWorld('amazon', [e]);
    const life = e.life;
    world.source = 'strafe';
    damageEnemy(world, e, NaN);
    expect(e.life).toBe(life);
    expect(keepFinite(world)).toEqual(['NaN hit on a monster (strafe, physical)']);
    // Noted once: the next frame is a sound one.
    expect(keepFinite(world)).toEqual([]);
    // A hit meant to kill outright (Infinity: an act's end, a Paladin's conversion ending) still does. Its kill rolls
    // no horde item (combat.ts hordeItem), whose floor label needs a page: now and then it failed a full run.
    const roll = drawFrom(Math.random).mockReturnValue(0.99);
    damageEnemy(world, e, Infinity);
    roll.mockRestore();
    expect(e.dead).toBe(true);
  });

  test('is dropped on the hero, her life kept', () => {
    const world = castWorld('amazon', []);
    Object.assign(world.player, { life: 2000, maxLife: 3669 });
    takeHit(world, NaN, false, 'fire');
    expect(world.player.life).toBe(2000);
    expect(keepFinite(world)).toEqual(['NaN hit on the hero (no blow, fire)']);
  });
});

describe('Life Tap on a monster whose life went NaN (HOR-5930)', () => {
  test('heals nothing, and the hero keeps a number', () => {
    const e = dummy(120, 0);
    const world = castWorld('necromancer', [e]);
    castOnce(world, build({ lifeTap: 8 }), 'lifeTap', 0.1);
    Object.assign(world.player, { life: 100, maxLife: 100000 });
    const update = kitFor('necromancer')!.update!;
    // A real loss heals.
    e.life -= 10000;
    update(world, DT);
    world.time += DT;
    runTimers(world);
    const healed = world.player.life;
    expect(healed).toBeGreaterThan(100);
    e.life = NaN;
    for (let i = 0; i < 3; i++) {
      update(world, DT);
      world.time += DT;
      runTimers(world);
    }
    expect(world.player.life).toBe(healed);
  });
});

describe("a hero's life left NaN is put right before the draw (finite.ts, HOR-5930)", () => {
  test('back to what it last was, and named', () => {
    const world = castWorld('amazon', []);
    Object.assign(world.player, { life: 1234, maxLife: 3669 });
    expect(keepFinite(world)).toEqual([]);
    world.player.life = NaN;
    expect(keepFinite(world)).toEqual(['hero life (NaN of 3669)']);
    expect(world.player.life).toBe(1234);
  });

  test('to her full life on the first frame, with nothing to go back to', () => {
    const world = castWorld('amazon', []);
    Object.assign(world.player, { life: NaN, maxLife: 3669 });
    expect(keepFinite(world)).toEqual(['hero life (NaN of 3669)']);
    expect(world.player.life).toBe(3669);
  });
});
