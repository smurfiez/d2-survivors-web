// A skill casts as often at the run's 30 ticks a second as its recharge says (HOR-7085, skills.ts updateSkills): what
// a step runs past the recharge's end is carried into the next, where dropping it lost up to a tick a cast (Fire Bolt's
// 0.85 s recharge cast about 2% fewer times at 1/30 s steps than at 1/600 s ones).
import { expect, test } from 'vitest';
import { updateSkills } from '../src/game/skills.ts';
import { castWorld, dummy } from './castWorld.ts';

/** Casts of Fire Bolt in `seconds` of steps `dt` long, on a monster that never falls. */
function casts(dt: number, seconds: number) {
  const target = dummy(120, 0);
  target.life = target.maxLife = 1e12;
  const world = castWorld('sorceress', [target]);
  const skills = [{ id: 'fireBolt' as const, level: 1, cooldown: 0 }];
  let n = 0;
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    world.time += dt;
    if (updateSkills(world, { skills, passives: {} }, dt)) n++;
  }
  return n;
}

test('Fire Bolt casts as often at the run\'s tick as at a fine step', { timeout: 60_000 }, () => {
  const fine = casts(1 / 600, 120);
  expect(fine).toBeGreaterThan(100);
  expect(Math.abs(casts(1 / 30, 120) - fine)).toBeLessThanOrEqual(1);
});
