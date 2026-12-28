// Steering always wins over the skills that carry the hero (HOR-372): a Barbarian with Whirlwind and Leap, or a
// Paladin with Charge, steered at a chest across a field of monsters gets there as directly as without them, never
// past it, and a skill under way lets go the moment the player steers off it. Standing, they still go at the monsters
// near him (HOR-136).
import { describe, expect, test } from 'vitest';
import { build, castWorld, dummy, SKILLS } from './castWorld.ts';
import { updateSkills } from '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { reachAhead, steeredOff } from '../src/game/classes/kit.ts';
import { runTimers, updateProjectiles } from '../src/game/effects.ts';
import type { Learned } from '../src/game/skills.ts';
import type { Pickup, SkillState, World } from '../src/game/types.ts';

void SKILLS;
const DT = 1 / 60;

function chest(x: number, y: number) {
  return { kind: 'chest', x, y, value: 0, magnet: false, dead: false, item: null } as unknown as Pickup;
}

/** A field of still monsters either side of the line from the origin to (700, 0), and some on it. */
function field() {
  const enemies = [];
  for (let x = 80; x <= 640; x += 80) {
    enemies.push(dummy(x, 70), dummy(x + 40, -90), dummy(x + 20, 160), dummy(x - 30, -170));
    if (x % 160 === 0) enemies.push(dummy(x, 12));
  }
  return enemies;
}

interface Walk {
  /** Seconds until he stood on the chest, or Infinity. */
  arrived: number;
  /** How far off the straight line to the chest he ever was, and how far along it he ever got. */
  off: number;
  furthest: number;
  /** The most a frame ever took him away from where he was steered. */
  strayed: number;
  /** The skills he cast on the way. */
  casts: string[];
}

/**
 * Plays `seconds` of a run as Game.update does: the player steers him at (tx, ty) (with keys, or by a click when
 * `click`), then his skills cast, fly and keep up. Returns how directly he got there.
 */
function walk(world: World, learned: Learned, tx: number, ty: number, o: { click?: boolean; seconds?: number } = {}): Walk {
  const { player } = world;
  const skills: SkillState[] = learned.skills.map((s) => ({ ...s, cooldown: 0 }));
  const update = kitFor(player.cls)?.update;
  const result: Walk = { arrived: Infinity, off: 0, furthest: 0, strayed: 0, casts: [] };
  const length = Math.hypot(tx, ty);
  for (let t = 0; t < (o.seconds ?? 8); t += DT) {
    world.time += DT;
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    const dx = tx - player.x;
    const dy = ty - player.y;
    const d = Math.hypot(dx, dy);
    if (d < player.radius + 10) {
      result.arrived = Math.min(result.arrived, t);
      break;
    }
    const move = { x: dx / d, y: dy / d };
    player.goal = o.click ? { x: tx, y: ty } : null;
    player.x += move.x * player.speed * DT;
    player.y += move.y * player.speed * DT;
    player.facingX = player.steerX = move.x;
    player.facingY = player.steerY = move.y;
    player.stillFor = 0;
    const cast = updateSkills(world, { skills, passives: learned.passives }, DT);
    if (cast) result.casts.push(cast.name);
    updateProjectiles(world, DT);
    update?.(world, DT);
    runTimers(world);
    result.off = Math.max(result.off, Math.abs((player.y * tx - player.x * ty) / length));
    result.furthest = Math.max(result.furthest, (player.x * tx + player.y * ty) / length);
    result.strayed = Math.max(result.strayed, Math.hypot(tx - player.x, ty - player.y) - d);
  }
  return result;
}

function run(cls: ClassName, learned: Learned, o: { click?: boolean } = {}) {
  const world = castWorld(cls, field());
  world.pickups.push(chest(700, 0));
  return walk(world, learned, 700, 0, o);
}

describe('steering always wins (HOR-372)', () => {
  const none = run('barbarian', build({}));

  test('without skills he walks straight to the chest', () => {
    expect(none.arrived).toBeLessThan(5);
    expect(none.off).toBeLessThan(1);
  });

  for (const click of [false, true]) {
    const how = click ? 'clicked' : 'steered with keys';
    test(`a Barbarian with Whirlwind and Leap ${how} at a chest gets there as directly`, () => {
      const barb = run('barbarian', build({ whirlwind: 8, leap: 8 }), { click });
      expect(barb.casts).toContain('Whirlwind');
      expect(barb.casts).toContain('Leap');
      expect(barb.arrived).toBeLessThanOrEqual(none.arrived + DT);
      expect(barb.off).toBeLessThan(1);
      // Never past it.
      expect(barb.furthest).toBeLessThanOrEqual(700);
    });

    test(`a Paladin with Charge ${how} at a chest gets there as directly, never past it`, () => {
      const pally = run('paladin', build({ charge: 8 }), { click });
      expect(pally.casts).toContain('Charge');
      expect(pally.arrived).toBeLessThanOrEqual(none.arrived + DT);
      expect(pally.off).toBeLessThan(1);
      expect(pally.furthest).toBeLessThanOrEqual(700);
    });
  }

  test('turning for a chest beside his way, Whirlwind and Leap never carry him on the old way', () => {
    const turn = (learned: Learned) => {
      const world = castWorld('barbarian', field());
      world.pickups.push(chest(250, 260));
      // Running along the field, then he sees the chest and turns for it.
      walk(world, learned, 2000, 0, { seconds: 0.25 });
      return walk(world, learned, 250, 260);
    };
    const plain = turn(build({}));
    const barb = turn(build({ whirlwind: 8, leap: 8 }));
    expect(barb.casts.length).toBeGreaterThan(0);
    expect(barb.arrived).toBeLessThanOrEqual(plain.arrived + DT);
    expect(barb.strayed).toBeLessThanOrEqual(1e-9);
  });

  test('a leap never comes down past where a click walks him', () => {
    const world = castWorld('barbarian', [dummy(60, 140), dummy(300, 200)]);
    const barb = walk(world, build({ leap: 8 }), 150, 0, { click: true, seconds: 2 });
    expect(barb.casts).toContain('Leap');
    expect(barb.furthest).toBeLessThanOrEqual(150);
  });

  test('with less room than a short leap to the chest, he walks', () => {
    const world = castWorld('barbarian', [dummy(60, 140)]);
    world.player.stillFor = 0;
    world.pickups.push(chest(70, 4));
    expect(reachAhead(world, { x: 1, y: 0 }, 280)).toBe(70);
    expect(walk(world, build({ leap: 8 }), 70, 4, { seconds: 1 }).casts).not.toContain('Leap');
  });

  test('a chest or an item well off his way, or gold, does not cut a leap short', () => {
    const world = castWorld('barbarian', []);
    world.pickups.push(chest(100, 120), { ...chest(90, 0), kind: 'gold' } as Pickup);
    expect(reachAhead(world, { x: 1, y: 0 }, 280)).toBe(280);
  });

  test('steered off a leap, he comes down where he is and goes the new way', () => {
    const world = castWorld('barbarian', [dummy(400, 0), dummy(200, 150)]);
    const { player } = world;
    // A few frames along +x, so the leap sets off that way...
    walk(world, build({ leap: 8 }), 1000, 0, { seconds: 0.2 });
    expect(player.action?.mode).toBe('S1');
    const turnedAt = { x: player.x, y: player.y };
    // ...then he turns straight down: he walks there at his own pace, the leap gone.
    walk(world, build({}), player.x, player.y + 400, { seconds: 0.5 });
    expect(player.action).toBeNull();
    expect(Math.abs(player.x - turnedAt.x)).toBeLessThan(1);
    expect(player.y - turnedAt.y).toBeLessThanOrEqual(player.speed * (0.5 + 2 * DT));
  });

  test('walking, Whirlwind never carries him faster than he runs', () => {
    const world = castWorld('barbarian', field());
    const { player } = world;
    const skills: SkillState[] = [{ id: 'whirlwind', level: 8, cooldown: 0 }];
    const update = kitFor('barbarian')?.update;
    let whirled = false;
    for (let i = 0; i < 120; i++) {
      world.time += DT;
      world.grid.clear();
      for (const e of world.enemies) world.grid.insert(e);
      const before = { x: player.x, y: player.y };
      player.x += player.speed * DT;
      player.stillFor = 0;
      whirled = !!updateSkills(world, { skills, passives: {} }, DT) || whirled;
      update?.(world, DT);
      runTimers(world);
      expect(Math.hypot(player.x - before.x, player.y - before.y)).toBeLessThanOrEqual(player.speed * DT + 1e-6);
    }
    expect(whirled).toBe(true);
  });

  test('standing, he still leaps and whirls at the monsters near him (HOR-136)', () => {
    for (const id of ['leap', 'whirlwind'] as const) {
      const world = castWorld('barbarian', [dummy(150, 0)]);
      const skills: SkillState[] = [{ id, level: 8, cooldown: 0 }];
      for (let i = 0; i < 40; i++) {
        world.time += DT;
        world.grid.clear();
        for (const e of world.enemies) world.grid.insert(e);
        world.player.stillFor += DT;
        updateSkills(world, { skills, passives: {} }, DT);
        runTimers(world);
      }
      expect(world.player.x).toBeGreaterThan(60);
    }
  });

  test('a skill steered along lets go once the player stops or turns more than 45° off it; one he stood for once he steers off', () => {
    const p = { stillFor: 0, steerX: 1, steerY: 0 } as World['player'];
    expect(steeredOff(p, { x: 1, y: 0 }, true)).toBe(false);
    expect(steeredOff(p, { x: Math.SQRT1_2 + 0.01, y: Math.SQRT1_2 - 0.01 }, true)).toBe(false);
    expect(steeredOff(p, { x: 0, y: 1 }, true)).toBe(true);
    expect(steeredOff({ ...p, stillFor: DT }, { x: 1, y: 0 }, true)).toBe(true);
    expect(steeredOff({ ...p, stillFor: DT }, { x: 0, y: 1 }, false)).toBe(false);
    expect(steeredOff(p, { x: 0, y: 1 }, false)).toBe(true);
  });
});
