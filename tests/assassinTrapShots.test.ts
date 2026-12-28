// HOR-5412: D2's sentries fire every shot their skill gives them (skills.txt Param1: Lightning Sentry's 10, Death
// Sentry's 5 and one more a 3 of Fire Blast's points). Here, with every trap skill casting on its own, a trap that
// displaced the last of a shallower kind shrank the kinds' places (HOR-2661) as it took that one's, and placeTrap then
// retired the oldest standing trap of any kind on top: at Terror 100 not one trap of the 2,600 a Trapsin laid in 10
// minutes fired all its shots, Lightning Sentry 1.8 of its 10. And Death Sentry, a deeper evolution, displaced
// Lightning Sentry, the stronger sentry a place (three synergies to its one), so it fired 3 of its 10 once that was
// fixed. Each trap goes down now only where the places hold it, and the two top sentries share a rank.
import { describe, expect, test } from 'vitest';
import { build, castWorld, dummy } from './castWorld.ts';
import { seedRandom } from './random.ts';
import { updateSkills } from '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { trapsOf } from '../src/game/classes/assassin.ts';
import { runTimers, updateProjectiles, updateRings, updateZones } from '../src/game/effects.ts';
import type { Enemy, SkillState } from '../src/game/types.ts';

const DT = 1 / 60;

/** Rings of monsters that never die, all in her traps' reach and her throw. */
function horde(): Enemy[] {
  const list: Enemy[] = [];
  for (const r of [60, 120, 180, 240]) for (let i = 0; i < 12; i++) list.push(dummy(Math.cos((i / 12) * Math.PI * 2) * r, Math.sin((i / 12) * Math.PI * 2) * r));
  return list;
}

/** A Trapsin's five trap skills and both Fire Blast and Shock Web, casting at `cast` of their recharge for `seconds`. */
function play(seconds: number, cast: number) {
  seedRandom(11);
  const world = castWorld('assassin', horde());
  world.player.castSpeed = cast;
  const learned = build({ chargedBoltSentry: 8, lightningSentry: 1, deathSentry: 1, fireTrauma: 8, wakeOfFireSentry: 1, infernoSentry: 1, shockField: 8 });
  const skills: SkillState[] = learned.skills.map((s) => ({ ...s, cooldown: 0 }));
  world.held = skills;
  const update = kitFor('assassin')!.update!;
  const fallen = new Set<object>();
  const gone: { kind: string; shots: number }[] = [];
  let most = 0;
  for (let t = 0; t < seconds; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) world.grid.insert(e);
    updateSkills(world, { skills, passives: learned.passives }, DT);
    updateProjectiles(world, DT);
    updateRings(world, DT);
    updateZones(world, DT);
    update(world, DT);
    world.time += DT;
    runTimers(world);
    const traps = trapsOf(world);
    most = Math.max(most, traps.filter((trap) => !trap.dying).length);
    // A trap's shots left as it starts to fall apart: none, once it has fired them all.
    for (const trap of traps) if (trap.dying && !fallen.has(trap)) (fallen.add(trap), gone.push({ kind: trap.kind, shots: trap.shots }));
  }
  return { most, gone };
}

describe("her sentries fire every shot (HOR-5412)", () => {
  const { most, gone } = play(60, 0.5);

  test('never more traps stand than the five and a place a kind past the first', () => {
    // Five kinds: nine places. 29 stood at Terror 100 when a trap was set down past the places.
    expect(most).toBeLessThanOrEqual(9);
    expect(most).toBeGreaterThanOrEqual(5);
  });

  test('every Lightning Sentry and Death Sentry that goes has fired all its shots', () => {
    const sentries = gone.filter((g) => g.kind === 'lightning' || g.kind === 'death');
    // Before: displaced and retired with most of their shots kept, Lightning Sentry 1.8 of its 10 fired.
    expect(sentries.length).toBeGreaterThanOrEqual(6);
    for (const g of sentries) expect(g.shots, g.kind).toBeLessThanOrEqual(0);
  });

  test('both top sentries stand: Death Sentry no longer displaces Lightning Sentry', () => {
    expect(gone.filter((g) => g.kind === 'lightning').length).toBeGreaterThanOrEqual(3);
    expect(gone.filter((g) => g.kind === 'death').length).toBeGreaterThanOrEqual(3);
  });
});
