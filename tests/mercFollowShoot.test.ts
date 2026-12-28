// A ranged merc shoots while she follows a moving hero (HOR-9419): from anywhere within DRIFT of her place, as HOR-2609
// meant. She ran after a place she never caught (she stopped only right on it, slower than it near it) and shot about
// once in 20 s while the hero walked through a crowd, against 25 standing.
import { describe, expect, test } from 'vitest';
import type { HeroView } from '../src/game/heroView.ts';
import { bringMerc, updateMerc } from '../src/game/merc.ts';
import { PET_WARP } from '../src/game/minions.ts';
import { newPlayer } from '../src/game/player.ts';
import { runTimers } from '../src/game/effects.ts';
import type { MercType } from '../src/game/hire.ts';
import { castWorld, dummy } from './castWorld.ts';

type Type = MercType;

/**
 * The merc of `type` in a ring of 16 monsters that keep round the hero, 60 to 150 units out, while she walks east at
 * `speed`× her own pace (zigzag: turning a quarter each second) for `seconds`. Her attacks, the share of frames she ran
 * and how far she got from the hero.
 */
function follow(type: Type, picks: string[], speed: number, seconds = 20, zigzag = false) {
  const hero = newPlayer('paladin', {} as HeroView);
  hero.level = 90;
  const world = castWorld('paladin', [], hero);
  const merc = bringMerc(world, { type, name: 0, picks, onDeath: () => {} })!;
  const ring = Array.from({ length: 16 }, (_, i) => ({ a: (i / 16) * Math.PI * 2, r: 60 + (i % 4) * 30 }));
  const monsters = ring.map(({ a, r }) => dummy(hero.x + Math.cos(a) * r, hero.y + Math.sin(a) * r));
  world.enemies.push(...monsters);
  // Her own speed is what she walks at (a Charge, Herald's Faster Run/Walk), as the merc paces himself by it.
  const pace = hero.speed * speed;
  if (speed) hero.speed = pace;
  const dt = 1 / 60;
  let attacks = 0;
  let running = 0;
  let frames = 0;
  let farthest = 0;
  for (let t = 0; t < seconds; t += dt) {
    const way = zigzag ? (Math.floor(t) % 4) * (Math.PI / 2) : 0;
    hero.x += Math.cos(way) * pace * dt;
    hero.y += Math.sin(way) * pace * dt;
    hero.facingX = Math.cos(way);
    hero.facingY = Math.sin(way);
    monsters.forEach((e, i) => {
      e.x = hero.x + Math.cos(ring[i].a) * ring[i].r;
      e.y = hero.y + Math.sin(ring[i].a) * ring[i].r;
    });
    world.grid.clear();
    for (const e of monsters) world.grid.insert(e);
    const before = merc.attackIn;
    updateMerc(world, dt);
    world.time += dt;
    runTimers(world);
    frames++;
    if (merc.mode === 'RN') running++;
    if (merc.attackIn > before + 0.01) attacks++;
    farthest = Math.max(farthest, Math.hypot(merc.player.x - hero.x, merc.player.y - hero.y));
  }
  return { attacks, running: running / frames, farthest };
}

const rogue = ['innerSight', 'fireArrow'];

// Before HOR-9419 she shot once in 20 s at 1×, 1.5× and 3×, running 96% of the time; 25 times standing.
describe('a ranged merc shoots while she follows (HOR-9419)', () => {
  test('standing, the Rogue shoots about every 0.8 s', () => {
    expect(follow('rogue', rogue, 0).attacks).toBeGreaterThanOrEqual(20);
  });

  test.each([0.5, 1, 1.5, 3])('with the hero walking at %s× through a crowd, she shoots, and keeps up', (speed) => {
    const { attacks, running, farthest } = follow('rogue', rogue, speed);
    expect(attacks).toBeGreaterThanOrEqual(6);
    expect(running).toBeLessThan(0.8);
    expect(farthest).toBeLessThan(speed <= 1 ? 200 : PET_WARP);
  });

  test('turning every second, she still shoots and keeps up', () => {
    const { attacks, farthest } = follow('rogue', rogue, 1, 20, true);
    expect(attacks).toBeGreaterThanOrEqual(4);
    expect(farthest).toBeLessThan(200);
  });

  test('the Iron Wolf, ranged too, shoots while he follows', () => {
    expect(follow('ironWolf', [], 1).attacks).toBeGreaterThanOrEqual(6);
  });

  // The melee ones' following is HOR-2609's and HOR-2735's, untouched: as before, no fewer blows and no farther off.
  test.each([
    ['desert', ['jab', 'prayer'], 25, 4],
    ['barbarian', [], 31, 4],
  ] as const)('the %s merc fights as before, standing and following at 1×', (type, picks, standing, walking) => {
    expect(follow(type, [...picks], 0).attacks).toBeGreaterThanOrEqual(standing);
    const { attacks, farthest } = follow(type, [...picks], 1);
    expect(attacks).toBeGreaterThanOrEqual(walking);
    expect(farthest).toBeLessThan(250);
  });
});

/** Not a check: the numbers for the ticket (MERC_NUMBERS=1). */
test.skipIf(!process.env.MERC_NUMBERS)('numbers', () => {
  const say = (what: string, r: ReturnType<typeof follow>) => process.stderr.write(`\nNUM ${what}: ${JSON.stringify(r)}`);
  for (const s of [0, 0.5, 1, 1.5, 3]) say(`rogue ${s}`, follow('rogue', rogue, s));
  say('rogue zigzag', follow('rogue', rogue, 1, 20, true));
  for (const s of [0, 1, 3]) say(`desert ${s}`, follow('desert', ['jab', 'prayer'], s));
  for (const s of [0, 1, 3]) say(`barbarian ${s}`, follow('barbarian', [], s));
  for (const s of [0, 1]) say(`ironWolf ${s}`, follow('ironWolf', [], s));
});
