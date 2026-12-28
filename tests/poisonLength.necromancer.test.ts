// HOR-7947: the Necromancer's own Poison Explosion and Poison Dagger poison for D2 1.14's length at the D2 level his
// points stand for (skills.txt ELen 50 and ELevLen 10 frames a level for both: 2 s at level 1, 9.6 s at 20), as an
// item's Poison Explosion has since HOR-5884. A card's levels are D2's hard points (gearHooks.ts d2Level: 8 levels are
// 20, an evolution is 20), and each of gear's +skills is CASTER_GEAR_D2_LEVELS of D2's, as his damage grows by them
// (d2Damage.ts d2GearGrowth). His own Poison Explosion poisoned for 2 s and his Poison Dagger for 3 s at every level.
// Poison Nova keeps its 3 s, past D2's 2 (ELen 50, no ELevLen): shorter would leave gaps between its 2 s casts.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, SKILLS } from './castWorld.ts';
import { isPoisoned } from '../src/game/afflictions.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import { ownPoisonTime } from '../src/game/classes/necromancer.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';

/** castWorld.ts's frame. */
const DT = 1 / 60;

/** Seconds a monster stays poisoned after one cast of `id` at `level`, with `plus` of gear's +all skills. */
function poisonedFor(id: SkillId, level: number, plus = 0) {
  const target = dummy(id === 'poisonDagger' ? 60 : 120, 0);
  const enemies = [target];
  if (id === 'poisonExplosion') {
    // A monster just slain beside it: his first update notes the corpse the cast bursts.
    const slain = dummy(140, 10);
    slain.life = 0;
    slain.dead = true;
    enemies.push(slain);
  }
  const player = newPlayer('necromancer', {} as HeroView);
  player.allSkills = plus;
  const world = castWorld('necromancer', enemies, player);
  if (id === 'poisonExplosion') {
    kitFor('necromancer')!.update!(world, DT);
    world.time += DT;
  }
  let frames = 0;
  const cast = castOnce(world, build({ [id]: level }), id, 30, (w) => {
    if (isPoisoned(w, target)) frames++;
  });
  expect(cast).toBe(true);
  return frames * DT;
}

describe("the Necromancer's poison lasts D2's length at his D2 level (HOR-7947)", () => {
  test("Poison Explosion: an evolution's 20 points, D2's 9.6 s; each +skill D2's 4 levels, 1.6 s more", () => {
    expect(poisonedFor('poisonExplosion', 1)).toBeCloseTo(9.6, 1);
    expect(poisonedFor('poisonExplosion', 1, 2)).toBeCloseTo(12.8, 1);
  });

  test("Poison Dagger: level 1's 3 points, D2's 2.8 s, to level 8's 20, 9.6 s; a +skill 1.6 s more", () => {
    expect(poisonedFor('poisonDagger', 1)).toBeCloseTo(2.8, 1);
    expect(poisonedFor('poisonDagger', 8)).toBeCloseTo(9.6, 1);
    expect(poisonedFor('poisonDagger', 8, 1)).toBeCloseTo(11.2, 1);
  });

  test('Poison Nova keeps its 3 s', () => {
    expect(poisonedFor('poisonNova', 1)).toBeCloseTo(3, 1);
  });

  test("ownPoisonTime: D2's frames at the D2 level a card level and gear's +skills stand for", () => {
    // skills.txt ELen 50 + ELevLen 10 a level, 25 frames a second.
    expect(ownPoisonTime(1, 1, 1)).toBeCloseTo(9.6, 9);
    expect(ownPoisonTime(1, 3, 1)).toBeCloseTo(12.8, 9);
    expect(ownPoisonTime(1, 1, 8)).toBeCloseTo(2.8, 9);
    expect(ownPoisonTime(4, 4, 8)).toBeCloseTo(5.6, 9);
    expect(ownPoisonTime(8, 8, 8)).toBeCloseTo(9.6, 9);
  });

  test('the cards say the length a cast poisons for', () => {
    expect(SKILLS.poisonExplosion.describe(1, 1)).toContain('over 9.6s');
    expect(SKILLS.poisonDagger.describe(8, 8)).toContain('over 9.6 seconds');
  });
});
