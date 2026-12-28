// HOR-8766: a caster is dealt no weapon skill in The Siege. A player from the beta (28 Nov) found the cards made for
// melee heroes. D2's items' caster oskills are nearly all the
// Sorceress's, which she's never offered, so her skill cards were one caster's (Arctic Blast) to six melee ones.
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
// The weapon-blows measure works a skill out on a plain hero of its class (skills.ts measureWeaponBlows): the game's
// tables in, as castWorld.ts loads them, as the page has them before any hand is dealt.
import './castWorld.ts';
import { SimRandom } from '../src/game/simRandom.ts';
import { boonPool, newBoons, rollBoons, VETTED_SKILLS, WEAPON_BOONS, weaponHero, type Boon } from '../src/game/siege/boons.ts';
import { dealsWeaponBlows } from '../src/game/weaponBlows.ts';
import type { ClassName } from '../src/game/classes/kit.ts';

const seeded = (seed: number) => {
  const r = new SimRandom(seed);
  return () => r.next();
};
const skillIds = (boons: Boon[]) => boons.flatMap((b) => (b.kind === 'skill' ? [b.id as string] : []));

describe('The Siege deals a caster no weapon skill (HOR-8766)', () => {
  test('the weapon skills are the ones that strike with her weapon, or a wereform', () => {
    for (const id of ['berserk', 'whirlwind', 'vengeance', 'zeal', 'guidedArrow', 'wearwolf', 'wearbear']) expect(dealsWeaponBlows(id), id).toBe(true);
    for (const id of ['meteor', 'fireBall', 'hydra', 'arcticBlast', 'inferno', 'fireWall', 'frozenOrb', 'blessedHammer']) expect(dealsWeaponBlows(id), id).toBe(false);
    // Every one of them is a weapon skill by the measure, and none of the pool's others is: a skill joining the pool
    // that strikes with the weapon joins WEAPON_BOONS too.
    for (const id of VETTED_SKILLS) expect(dealsWeaponBlows(id), id).toBe(WEAPON_BOONS.includes(id));
  });

  test('her main damage skill, the most points, says which she is', () => {
    expect(weaponHero([{ id: 'frozenOrb', level: 20 }, { id: 'warmth', level: 5 }])).toBe(false);
    expect(weaponHero([{ id: 'whirlwind', level: 20 }, { id: 'battleOrders', level: 20 }])).toBe(true);
    expect(weaponHero([{ id: 'zeal', level: 12 }, { id: 'blessedHammer', level: 20 }])).toBe(false);
    expect(weaponHero([{ id: 'zeal', level: 20 }, { id: 'blessedHammer', level: 12 }])).toBe(true);
    // No damage skill yet: every hand as before.
    expect(weaponHero([])).toBe(true);
  });

  test.each(['sorceress', 'necromancer', 'amazon', 'druid'] as ClassName[])('a %s caster draws none of them in 300 hands; a weapon hero still does', (cls) => {
    const caster = newBoons(cls);
    const random = seeded(7);
    const dealt = new Set<string>();
    for (let i = 0; i < 300; i++) for (const c of rollBoons(caster, undefined, 3, random, false)) if (c.boon.kind === 'skill') dealt.add(c.boon.id);
    for (const id of WEAPON_BOONS) expect(dealt.has(id), id).toBe(false);
    const fighter = newBoons(cls);
    const r2 = seeded(7);
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) for (const c of rollBoons(fighter, undefined, 3, r2, true)) if (c.boon.kind === 'skill') seen.add(c.boon.id);
    const offered = skillIds(boonPool(cls)).filter((id) => WEAPON_BOONS.includes(id as never));
    for (const id of offered) expect(seen.has(id), id).toBe(true);
  });

  test("a caster Sorceress's skill cards are no longer mostly melee", () => {
    const all = skillIds(boonPool('sorceress'));
    const melee = all.filter((id) => WEAPON_BOONS.includes(id as never));
    expect(melee.length).toBe(7);
    expect(all.length - melee.length).toBe(5);
  });
});
