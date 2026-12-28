// HOR-9561: Uber Tristram's Prime Evils ran from a Necromancer's Terror. D2 never lets Terror (nor Howl, Dim Vision,
// Confuse) take a monster whose monstats row has `boss` set: CanSwitchAI (D2Common Units.cpp) refuses it, and the curse
// goes through it (SKILLNEC_ApplyCurseToUnit, D2CheckCorpseConsumed, MONSTERAI_CanApplyDebuffState), as Howl's does
// (MONSTERAI_ApplyTerrorToMonster). Uber Mephisto, Uber Diablo, Uber Baal and the Diablo Clone all have it, as the act
// bosses do; ours come in a super unique's rank, where Terror held them for 30% of its time.
import { describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts before the class modules, as the game does.
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { swayed } from '../src/game/enemies.ts';
import type { Enemy } from '../src/game/types.ts';

const ranked = (x: number, y: number, o: Partial<Enemy>) => Object.assign(dummy(x, y), o) as Enemy;

/** A pack round him: a plain monster, a super unique, a Prime Evil and the Diablo Clone. */
function pack() {
  return {
    plain: ranked(60, 0, {}),
    unique: ranked(-60, 0, { rank: 'boss' }),
    prime: ranked(0, 60, { rank: 'boss', prime: true }),
    clone: ranked(0, -60, { rank: 'boss', clone: true }),
  };
}

/** Whether `e` heads away from the hero at the origin. */
const runsOff = (e: Enemy) => !!e.heading && e.heading.x * e.x + e.heading.y * e.y > 0;

describe("D2's boss flag keeps Terror and Howl off the ubers (HOR-9561)", () => {
  test('only a plain monster or a super unique is swayed; an act boss, a Prime Evil and the Clone never', () => {
    const p = pack();
    expect(swayed(p.plain)).toBe(true);
    expect(swayed(p.unique)).toBe(true);
    expect(swayed(p.prime)).toBe(false);
    expect(swayed(p.clone)).toBe(false);
    expect(swayed(ranked(0, 0, { rank: 'actBoss' }))).toBe(false);
  });

  test("Terror puts the plain monster and the super unique to flight, never Uber Tristram's Prime Evil or the Clone", () => {
    const p = pack();
    const world = castWorld('necromancer', Object.values(p));
    castOnce(world, build({ terror: 8 }), 'terror', 0.3);
    expect(runsOff(p.plain)).toBe(true);
    expect(runsOff(p.unique)).toBe(true);
    expect(runsOff(p.prime)).toBe(false);
    expect(runsOff(p.clone)).toBe(false);
  });

  test("Howl frightens the plain monster and the super unique, never a Prime Evil or the Clone", () => {
    const p = pack();
    // Howl wants him crowded (barbarian.ts HOWL_CROWD).
    const crowd = Array.from({ length: 8 }, (_, i) => dummy(Math.cos(i) * 40, Math.sin(i) * 40));
    const world = castWorld('barbarian', [...Object.values(p), ...crowd]);
    world.player.life = world.player.maxLife * 0.3;
    castOnce(world, build({ howl: 8 }), 'howl', 0.1);
    expect(runsOff(p.plain)).toBe(true);
    expect(runsOff(p.unique)).toBe(true);
    expect(runsOff(p.prime)).toBe(false);
    expect(runsOff(p.clone)).toBe(false);
  });
});
