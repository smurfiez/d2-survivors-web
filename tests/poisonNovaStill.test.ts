// HOR-693 (HOR-663): a report that Poison Nova works only while he moves. Not a bug: the
// Necromancer's Poison Nova casts every 2 s whether he walks or stands (skills.ts updateSkills reads nothing of his
// steering), and a ring cast from where he stands poisons every monster in it. Poison doesn't stack (afflictions.ts),
// so monsters crowding a hero who stands stay at the one dose, each cast renewing it: no new green flash, nothing
// that looks like a new hit, though it keeps dealing its poison all along.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import { isPoisoned } from '../src/game/afflictions.ts';

/** Monsters all round the hero, from touching him to the ring's edge before HOR-5412 (230; 302 since). */
const crowd = () => [20, 60, 120, 180, 225].flatMap((r, i) => [0, 1, 2, 3].map((k) => dummy(Math.cos(k * 1.57 + i) * r, Math.sin(k * 1.57 + i) * r)));

/** What each monster lost to the nova over 10 s of casting, the hero standing or walking (`pace` a second). */
function novaFor(pace: number) {
  const monsters: Dummy[] = crowd();
  const world = castWorld('necromancer', monsters);
  castFor(world, build({ poisonNova: 1 }), 10, (w) => {
    // Walking, the crowd walks along with him, as monsters follow a hero.
    const step = pace / 60;
    w.player.x += step;
    for (const e of monsters) e.x += step;
  });
  return { monsters, world, lost: monsters.map((e) => e.hits.reduce((a, b) => a + b, 0)) };
}

describe('Poison Nova, the hero standing still (HOR-693)', () => {
  test('poisons every monster in its ring, and keeps them poisoned cast after cast', () => {
    const { monsters, world, lost } = novaFor(0);
    for (const e of monsters) expect(isPoisoned(world, e)).toBe(true);
    for (const l of lost) expect(l).toBeGreaterThan(0);
    // Ten seconds of poison on each: as long as the casts last, 60 ticks a second (the first lands as the ring reaches it).
    for (const e of monsters) expect(e.hits.length).toBeGreaterThan(9 * 60);
  });

  test('deals as much standing as walking', () => {
    const still = novaFor(0).lost;
    const walking = novaFor(150).lost;
    still.forEach((l, i) => expect(l).toBeCloseTo(walking[i], 3));
  });
});
