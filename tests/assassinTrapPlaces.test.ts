// HOR-2661: with Faster Cast Rate, Wake of Inferno (picked before Death Sentry) recharged faster than its traps spent
// themselves and took every one of the five places as it came free, since the skills cast in the order they were
// picked: Death Sentry beside it, as deep, cast twice a minute and Lightning Sentry once. Every trap skill she holds has
// a place of its own now: each kind standing past the first adds one to the five.
import { describe, expect, test } from 'vitest';
import { build, castWorld, dummy } from './castWorld.ts';
import { seedRandom } from './random.ts';
import { updateSkills, type Learned } from '../src/game/skills.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import { runTimers, updateProjectiles, updateRings, updateZones } from '../src/game/effects.ts';
import type { Enemy, SkillState } from '../src/game/types.ts';

const DT = 1 / 60;

/** Rings of monsters that never die, all in her traps' reach. */
function horde(): Enemy[] {
  const list: Enemy[] = [];
  for (const r of [60, 120, 180, 240]) for (let i = 0; i < 12; i++) list.push(dummy(Math.cos((i / 12) * Math.PI * 2) * r, Math.sin((i / 12) * Math.PI * 2) * r));
  return list;
}

/** Her casts of each skill over `seconds`, her recharges at `cast` of their length (Faster Cast Rate). */
function casts(learned: Learned, seconds: number, cast: number) {
  seedRandom(7);
  const world = castWorld('assassin', horde());
  world.player.castSpeed = cast;
  const skills: SkillState[] = learned.skills.map((s) => ({ ...s, cooldown: 0 }));
  const update = kitFor('assassin')!.update!;
  const fired = new Map<SkillId, number>(skills.map((s) => [s.id, 0]));
  for (let t = 0; t < seconds; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) world.grid.insert(e);
    const before = skills.map((s) => s.cooldown - DT);
    updateSkills(world, { skills, passives: learned.passives }, DT);
    skills.forEach((s, i) => s.cooldown > before[i] + 1e-9 && fired.set(s.id, fired.get(s.id)! + 1));
    updateProjectiles(world, DT);
    updateRings(world, DT);
    updateZones(world, DT);
    update(world, DT);
    world.time += DT;
    runTimers(world);
  }
  return fired;
}

describe('every trap skill has a place (HOR-2661)', () => {
  test("Death Sentry and Lightning Sentry beside a fast Wake of Inferno still stand, and Wake of Inferno's casts hold", () => {
    const report = casts(build({ infernoSentry: 1, deathSentry: 1, lightningSentry: 1 }), 30, 0.5);
    const inferno = casts(build({ infernoSentry: 1 }), 30, 0.5).get('infernoSentry')!;
    // Before: Death Sentry 2 casts in these 30 s and Lightning Sentry about none; Wake of Inferno as often as alone.
    // Death Sentry's sentries stand twice as long since HOR-4195 (11 shots with Wake of Inferno's Fire Blast held), so
    // fewer of them are thrown; and since HOR-5412 each sentry fires all its shots before another takes its place
    // (Lightning Sentry's 10, 12 s), where Death Sentry displaced it and a second trap went with each displacement.
    // Since HOR-7534 the two sentries recharge as Charged Bolt Sentry does at its top (1.92 s, was 3 s): with the seven
    // places full, they come 13 in these 30 s where they came 12 (Death Sentry 9 and Lightning Sentry 4, were 6 and 6).
    expect(report.get('deathSentry')!).toBeGreaterThanOrEqual(4);
    expect(report.get('lightningSentry')!).toBeGreaterThanOrEqual(4);
    expect(report.get('deathSentry')! + report.get('lightningSentry')!).toBeGreaterThanOrEqual(12);
    // Its casts hold their share: the three sentries, one rank since HOR-5412, share seven places (the five and one a
    // kind past the first), each firing its whole stream before it goes, where 14 came of traps thrown away unspent.
    expect(report.get('infernoSentry')!).toBeGreaterThanOrEqual(Math.min(inferno, 8));
  });
});
