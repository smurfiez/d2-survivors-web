// One NaN blacked out the field (HOR-1398): a Barbarian's Whirlwind at a monster not yet in the frame's grid (spawned
// since it was built) averaged an empty pack, and whirled him to NaN, where the camera followed. The whirl now always
// counts its target in the pack, and whatever a frame leaves non-finite is put right before the draw (finite.ts).
import { describe, expect, test } from 'vitest';
import { castWorld, dummy, SKILLS } from './castWorld.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { runTimers } from '../src/game/effects.ts';
import { keepFinite } from '../src/game/finite.ts';
import type { Missile, Projectile } from '../src/game/types.ts';

const DT = 1 / 60;
const finite = (...values: number[]) => values.every(Number.isFinite);

describe("a Whirlwind at a monster the frame's grid doesn't hold yet (HOR-1398)", () => {
  test('whirls him to it, every number finite', () => {
    // Spawned after this frame's grid was built (a breeder's young, one raised): world.enemies has it, the grid doesn't.
    const target = dummy(120, 0);
    const world = castWorld('barbarian', [target]);
    expect((SKILLS.whirlwind as { cast: (w: typeof world, l: number) => boolean }).cast(world, 8)).toBe(true);
    const action = world.player.action!;
    expect(finite(action.time, action.duration)).toBe(true);
    const update = kitFor('barbarian')!.update!;
    for (let i = 0; i < 90; i++) {
      update(world, DT);
      world.time += DT;
      runTimers(world);
      expect(finite(world.player.x, world.player.y, world.player.facingX, world.player.facingY)).toBe(true);
    }
    // He went to it.
    expect(Math.hypot(world.player.x - target.x, world.player.y - target.y)).toBeLessThan(40);
  });
});

describe('a frame left with a NaN is put right before the draw (finite.ts)', () => {
  test('a sound frame is left exactly as it was', () => {
    const world = castWorld('barbarian', [dummy(120, 0), dummy(-80, 30)]);
    world.player.action = { mode: 'A1', time: 0.1, duration: 0.36 };
    const before = JSON.stringify({ p: world.player, e: world.enemies });
    expect(keepFinite(world)).toEqual([]);
    expect(JSON.stringify({ p: world.player, e: world.enemies })).toBe(before);
  });

  test('the hero goes back where she last stood, her undrawable action dropped; a monster comes back beside her', () => {
    const [near, lost] = [dummy(120, 0), dummy(-80, 30)];
    const world = castWorld('barbarian', [near, lost]);
    world.player.x = 300;
    world.player.y = -40;
    expect(keepFinite(world)).toEqual([]);
    // The whirl that went wrong: NaN where he stands, faces and how long his swing lasts.
    Object.assign(world.player, { x: NaN, y: NaN, facingX: NaN, facingY: NaN, stride: NaN, action: { mode: 'A1', time: 0, duration: NaN } });
    lost.x = NaN;
    lost.direction = NaN;
    const fixed = keepFinite(world);
    expect(fixed.join('; ')).toMatch(/hero position.*hero facing.*hero action \(A1, 0 of NaN s\).*hero stride.*1 monster/);
    expect([world.player.x, world.player.y]).toEqual([300, -40]);
    expect(finite(world.player.facingX, world.player.facingY, world.player.stride)).toBe(true);
    expect(world.player.action).toBeNull();
    expect(finite(lost.x, lost.y, lost.direction)).toBe(true);
    expect(Math.hypot(lost.x - 300, lost.y + 40)).toBeGreaterThan(50);
    expect([near.x, near.y]).toEqual([120, 0]);
    // Put right, the next frame is a sound one.
    expect(keepFinite(world)).toEqual([]);
  });

  test("a projectile or a missile flying at NaN is let go, a projectile's onExpire with it", () => {
    const world = castWorld('barbarian', []);
    let expired = 0;
    const axe = { x: 0, y: 0, vx: NaN, vy: NaN, age: 0.1, life: 0.8, dead: false, onExpire: () => expired++ } as unknown as Projectile;
    const blood = { x: NaN, y: 10, vx: 0, vy: 0, time: 0, duration: 0.5, direction: NaN, dead: false } as unknown as Missile;
    world.projectiles.push(axe);
    world.missiles.push(blood);
    expect(keepFinite(world)).toEqual(['1 projectile', '1 missile']);
    expect(axe.life).toBe(0);
    expect(axe.onExpire).toBeNull();
    expect(finite(axe.x, axe.y, axe.vx, axe.vy)).toBe(true);
    expect(blood.time >= blood.duration).toBe(true);
    expect(finite(blood.x, blood.y, blood.direction)).toBe(true);
    expect(expired).toBe(0);
  });

  test("an act's portal, which lasts till it's taken down, is left standing", () => {
    // portal.ts's pieces last Infinity: put right as non-finite, the portal's art went as it opened, every act.
    const world = castWorld('barbarian', []);
    const portal = { x: 40, y: 0, vx: 0, vy: 0, time: 3, duration: Infinity, direction: 0, dead: false } as unknown as Missile;
    world.missiles.push(portal);
    expect(keepFinite(world)).toEqual([]);
    expect(portal.duration).toBe(Infinity);
    expect([portal.x, portal.y]).toEqual([40, 0]);
  });
});
