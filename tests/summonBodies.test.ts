// Monsters go for her summons (HOR-5200, summonBodies.ts): each summon a body of its own, the nearest of the hero, her
// mercenary and her summons the one a monster goes for (enemies.ts mercAim), a missile striking the body it meets, and
// what lands on a summon its own life's, by its own rules, none of hers. A summon's life takes the Terror tier's climb on
// the horde's hit as his does (summonClimb), a revived or converted monster's none.
import { readFileSync } from 'node:fs';
import { Container, Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { asBlow, takeHit } from '../src/game/combat.ts';
import { minionsOf, refreshMinion, spawnMinion, updateMinions, type MinionDef } from '../src/game/minions.ts';
import { bodiesOf, bodyMet, nearestBody, summonClimb, tierDamageClimb } from '../src/game/summonBodies.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Enemy, World } from '../src/game/types.ts';

/** A world with the hero at the origin, at `tier` (0 for none), and no monsters. */
function worldAt(tier = 0) {
  const player = newPlayer('necromancer', {} as HeroView);
  player.maxLife = player.life = 1000;
  return {
    time: 0,
    layer: new Container(),
    art: { projectiles: { default: Texture.EMPTY } },
    player,
    difficulty: 'hell',
    terror: tier ? { tier } : undefined,
    afflictions: {},
    grid: { query: () => {} },
  } as unknown as World;
}

const def: MinionDef = { group: 'test', anims: null, life: 100, speed: 0, radius: 10, damage: 1, attackRate: 1, reach: 8 };
const monster = (x: number, y: number) => ({ x, y, radius: 10, dead: false }) as unknown as Enemy;

describe("her summons' bodies (HOR-5200)", () => {
  test('a monster goes for the nearest of the hero, her mercenary and her summons', () => {
    const world = worldAt();
    const m = spawnMinion(world, def, 100, 0);
    const body = bodiesOf(world)[0];
    expect(body).toBe(m.body);
    const e = monster(150, 0);
    // The hero 150 off, the summon 50: the summon.
    expect(nearestBody(world, e, 150, null)).toBe(body);
    // A mercenary nearer still: him.
    const merc = { ...world.player, x: 140, y: 0 };
    expect(nearestBody(world, e, 150, merc)).toBe(merc);
    // The hero nearer than either: her.
    expect(nearestBody(world, monster(-10, 0), 10, merc)).toBeNull();
  });

  test('a missile strikes the body it meets', () => {
    const world = worldAt();
    const m = spawnMinion(world, def, 100, 0);
    expect(bodyMet(world, 105, 0, 4, null, null)).toBe(m.body);
    expect(bodyMet(world, 300, 0, 4, null, null)).toBeNull();
  });

  test('a blow on its body is its life, none of hers, and it is no body once it falls', () => {
    const world = worldAt();
    const hero = world.player;
    const m = spawnMinion(world, def, 100, 0);
    world.player = m.body!;
    asBlow('melee', () => takeHit(world, 40, true, null));
    world.player = hero;
    expect(m.life).toBeCloseTo(60, 6);
    expect(hero.life).toBe(1000);
    world.player = m.body!;
    takeHit(world, 100, true, null);
    world.player = hero;
    world.time += 0.1;
    updateMinions(world, 0.1);
    world.time += 0.1;
    updateMinions(world, 0.1);
    expect(minionsOf(world, 'test')).toHaveLength(0);
    expect(bodiesOf(world)).toHaveLength(0);
  });

  test("its life takes the tier's climb, as her mercenary's does; a revived or converted one's none", () => {
    expect(summonClimb({ terror: undefined })).toBe(1);
    expect(tierDamageClimb(30)).toBeGreaterThan(2.5);
    const world = worldAt(30);
    const m = spawnMinion(world, def, 0, 0);
    expect(m.maxLife).toBeCloseTo(100 * tierDamageClimb(30), 6);
    // A skill level gained keeps it.
    refreshMinion(m, { life: 200, damage: 1 });
    expect(m.maxLife).toBeCloseTo(200 * tierDamageClimb(30), 6);
    const own = spawnMinion(world, { ...def, ownLife: true }, 0, 0);
    expect(own.maxLife).toBe(100);
  });

  test('casters whose skills are missiles go for the nearest of the party; those that curse or breathe keep to her (HOR-5250)', () => {
    const enemies = readFileSync('src/game/enemies.ts', 'utf8');
    const set = enemies.match(/const GOES_FOR_MERC = new Set<Behaviour>\(\[([^\]]*)\]\)/)![1];
    for (const kind of ['melee', 'ranged', 'priest', 'shaman']) expect(set).toContain(`'${kind}'`);
    for (const kind of ['knight', 'curser', 'breather', 'council', 'summoner']) expect(set).not.toContain(`'${kind}'`);
  });

  test("the monsters' crowd only shoves a summon now: its chip is gone", () => {
    const minions = readFileSync('src/game/minions.ts', 'utf8');
    expect(minions).not.toMatch(/HURT_SHARE|hurtTimer/);
  });
});
