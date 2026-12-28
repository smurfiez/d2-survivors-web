// HOR-8980: reports that Act I's mercenary never casts Inner Sight (2 and 3 Dec). She did cast
// it, but merc.ts `choose` held a lasting pick back until it ran out, and her Inner Sight lasts 8 s and 4 more a level:
// over two minutes at her level deep in Terror, laid only on the monsters round her as she cast, which a horde kills in
// seconds. And it drew nothing on them. D2's hireling AI (D2MOO AiThink.cpp, the hireling's skill roll) holds a pick
// back only while the hireling herself carries its state, and Inner Sight's goes on the monsters (SkillAma.cpp, its
// aura target state), so she rolls it on any attack; each monster it holds shows D2's innersight overlay.
import { describe, expect, test } from 'vitest';
import { Sprite, Texture } from 'pixi.js';
import { bringMerc, mercSkillMissiles, updateMerc } from '../src/game/merc.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { MissileAnim } from '../src/game/missiles.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { castWorld, dummy } from './castWorld.ts';
import { seedRandom } from './random.ts';

const DT = 1 / 60;

function deep() {
  seedRandom(3);
  const hero = newPlayer('sorceress', {} as HeroView);
  hero.level = 99;
  const first = sturdy(dummy(150, 0));
  const world = castWorld('sorceress', [first], hero);
  world.difficulty = 'hell';
  const rogue = bringMerc(world, { type: 'rogue', name: 0, picks: ['fireArrow', 'innerSight'], onDeath: () => {} })!;
  return { world, rogue, first };
}

function sturdy(e: Enemy) {
  e.life = e.maxLife = 1e12;
  return e;
}

function play(world: World, seconds: number, until?: () => boolean) {
  for (let t = 0; t < seconds; t += DT) {
    world.time += DT;
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    updateMerc(world, DT);
    if (until?.()) return true;
  }
  return false;
}

const sighted = (e: Enemy) => (e.damageTaken ?? 1) > 1;

describe("the Rogue's Inner Sight (HOR-8980)", () => {
  test('a monster that comes up after her cast takes it within seconds, not once the first one runs out', () => {
    const { world, rogue, first } = deep();
    expect(play(world, 60, () => sighted(first))).toBe(true);
    // Her Inner Sight at her level in Hell lasts over two minutes: before, she cast it once in that time.
    expect((200 + 100 * (rogue.stats.skills[0].d2Level - 1)) / 25).toBeGreaterThan(100);
    const late = sturdy(dummy(-150, 40));
    world.enemies.push(late);
    expect(play(world, 40, () => sighted(late))).toBe(true);
  });

  test("it shows D2's innersight overlay over each monster it holds, and her pick lends that art to any hero's run", () => {
    const { world, first } = deep();
    const frames = Array.from({ length: 24 }, () => new Texture());
    world.art.missiles.innersight = { frames: [frames], anchorX: 0.5, anchorY: 1, blend: 'add', framesPerDirection: 24, fps: 25, directions: 1 } as unknown as MissileAnim;
    play(world, 60, () => sighted(first));
    expect(world.layer.children.some((c) => c instanceof Sprite && frames.includes(c.texture))).toBe(true);
    expect(mercSkillMissiles('rogue', ['fireArrow', 'innerSight'])).toEqual(['innersight']);
    expect(mercSkillMissiles('rogue', ['fireArrow', 'coldArrow'])).toEqual([]);
  });
});
