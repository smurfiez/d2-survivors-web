// HOR-9019, the owner, 3 Dec ("ok"): a Possessed champion takes curses, Battle Cry and Inner Sight like any champion.
// HOR-455 had it take none, citing D2's MONTYPEFLAG_POSSESSED, but D2 1.14d only sets that flag
// (MONSTERUNIQUE_UMod38_Possessed) and no curse, aura or warcry reads it. In deep Terror and The Siege the immunity
// made them the wall players hit (Discord, 30 Nov to 3 Dec). Their life (twice a champion's) is unchanged.
import { describe, expect, test } from 'vitest';
import { castWorld, dummy, SKILLS } from './castWorld.ts';
import { curse, isCursed } from '../src/game/afflictions.ts';
import { resistance } from '../src/game/combat.ts';

/** A Possessed champion that stands still and never dies. */
function possessed(x: number) {
  return Object.assign(dummy(x, 0), { rank: 'champion' as const, mods: ['possessed'] });
}

describe('a Possessed champion takes curses (HOR-9019)', () => {
  test("the Necromancer's Amplify Damage takes it: its physical resistance down by 100", () => {
    const e = possessed(80);
    const world = castWorld('necromancer', [e]);
    world.grid.insert(e);
    expect(SKILLS.amplifyDamage.cast(world, 1)).toBe(true);
    expect(resistance(world, e, 'physical')).toBe(-100);
  });

  test("the Barbarian's Battle Cry takes it: it takes more", () => {
    const e = possessed(60);
    const world = castWorld('barbarian', [e]);
    world.grid.insert(e);
    expect(SKILLS.battleCry.cast(world, 1)).toBe(true);
    expect(e.damageTaken ?? 1).toBeGreaterThan(1);
  });

  test('Inner Sight and every other curse laid on it hold', () => {
    const e = possessed(60);
    const world = castWorld('amazon', [e]);
    world.grid.insert(e);
    curse(world, e, 0.2, 5, undefined, 'innerSight');
    expect(isCursed(world, e)).toBe(true);
  });
});
