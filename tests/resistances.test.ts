// HOR-449: monsters' resistances are D2's numbers (monstats ResDm, ResMa, ResFi, ResLi, ResCo, ResPo and their (N)/(H)
// columns), and an immunity breaks only as D2 breaks it. D2MOO: SUnitDmg.cpp SUNITDMG_ApplyResistancesAndAbsorb deals
// an element's damage times (100 - resistance)%, none at 100+, the resistance floored at -100; SkillNec.cpp
// sub_6FD0B450 (a curse's stats) and sub_6FD0B3D0 (an aura's, Conviction's) divide a lowered resistance by 5 on a
// monster whose own is 100 or more. Any curse that raised the damage a monster took used to break all its immunities.
import { describe, expect, test } from 'vitest';
import { curse, poison, updateAfflictions } from '../src/game/afflictions.ts';
import { lowerResistOf } from '../src/game/classes/necromancer.ts';
import { convictionResist, wearAuras } from '../src/game/classes/paladin.ts';
import { damageEnemy, damageShare, isImmune, nearestEnemies, resistance } from '../src/game/combat.ts';
import { minionsOf, spawnMinion, updateMinions, type MinionDef } from '../src/game/minions.ts';
import type { Element, Enemy, World } from '../src/game/types.ts';
import { build, castFor, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';

/** A still monster at (x, y) with D2's `resists` (immune at 100+). */
function resisting(resists: Partial<Record<Element, number>>, x = 120, y = 0): Dummy {
  const e = dummy(x, y);
  const immune = (Object.entries(resists) as [Element, number][]).flatMap(([element, r]) => (r >= 100 ? [element] : []));
  e.type = { ...e.type, resists, immune };
  return e;
}

/** What one hit of `amount` as `element` takes off `e` in `world`. */
function hit(world: World, e: Dummy, element: Element | null, amount = 100) {
  const was = e.hits.length;
  world.element = element;
  damageEnemy(world, e, amount);
  world.element = null;
  return e.hits.slice(was).reduce((sum, h) => sum + h, 0);
}

// A Hell Fallen (monstats fallen1 ResDm(H) 15, ResFi(H) 100, ResCo(H) 40) and Hell's Andariel (ResFi(H) -50).
const HELL_FALLEN = { physical: 15, fire: 100, cold: 40 };

describe("a monster's resistances, D2's: damage times (100 - resistance)%", () => {
  test("a Hell Fallen takes 85% of a physical hit, 60% of a cold one, all of a lightning one and none of fire", () => {
    const e = resisting(HELL_FALLEN);
    const world = castWorld('sorceress', [e]);
    expect(hit(world, e, 'physical')).toBeCloseTo(85, 10);
    expect(hit(world, e, 'cold')).toBeCloseTo(60, 10);
    expect(hit(world, e, 'lightning')).toBeCloseTo(100, 10);
    expect(hit(world, e, 'fire')).toBe(0);
    expect(isImmune(world, e, 'fire')).toBe(true);
    expect(isImmune(world, e, 'cold')).toBe(false);
  });

  test("a negative resistance takes more: Hell's Andariel at -50% fire takes 150%", () => {
    const e = resisting({ fire: -50 });
    expect(hit(castWorld('sorceress', [e]), e, 'fire')).toBeCloseTo(150, 10);
  });

  test('damage of no element (a monster fighting its own) is taken whole', () => {
    const e = resisting(HELL_FALLEN);
    expect(hit(castWorld('sorceress', [e]), e, null)).toBeCloseTo(100, 10);
  });

  test('a monster type without resistances (a fallback kind) is 100 to its immunities and 0 to the rest', () => {
    const e = dummy(120, 0);
    e.type = { ...e.type, resists: undefined, immune: ['fire'] };
    const world = castWorld('sorceress', [e]);
    expect(resistance(world, e, 'fire')).toBe(100);
    expect(resistance(world, e, 'cold')).toBe(0);
  });

  test("its poison resistance takes its share off poison's ticks", () => {
    const e = resisting({ poison: 75 });
    const world = castWorld('necromancer', [e]);
    poison(world, e, 100, 10);
    world.time += 1;
    updateAfflictions(world, 1);
    expect(e.hits.reduce((a, b) => a + b, 0)).toBeCloseTo(25, 10);
  });
});

describe('Amplify Damage and Decrepify lower physical resistance, and break only a physical immunity', () => {
  /** A Necromancer's one cast of `id` at `e`. */
  function cursed(id: 'amplifyDamage' | 'decrepify', e: Dummy) {
    const world = castWorld('necromancer', [e]);
    expect(castOnce(world, build({ [id]: 1 }), id, 0.5)).toBe(true);
    return world;
  }

  test('Amplify Damage: -100% physical in full on a monster under 100, so a 0% one takes double and a 50% one 150%', () => {
    const bare = resisting({});
    expect(hit(cursed('amplifyDamage', bare), bare, 'physical')).toBeCloseTo(200, 10);
    const tough = resisting({ physical: 50 });
    expect(hit(cursed('amplifyDamage', tough), tough, 'physical')).toBeCloseTo(150, 10);
  });

  test('D2 floors a resistance at -100: Amplify Damage on a -50% one still takes double', () => {
    const weak = resisting({ physical: -50 });
    const world = cursed('amplifyDamage', weak);
    expect(resistance(world, weak, 'physical')).toBe(-100);
    expect(hit(world, weak, 'physical')).toBeCloseTo(200, 10);
  });

  test('on a 110% physical immune it lands at a fifth: 90%, taking 10% of a physical hit', () => {
    const ghost = resisting({ physical: 110 });
    const world = cursed('amplifyDamage', ghost);
    expect(resistance(world, ghost, 'physical')).toBe(90);
    expect(isImmune(world, ghost, 'physical')).toBe(false);
    expect(hit(world, ghost, 'physical')).toBeCloseTo(10, 10);
  });

  test('it breaks no elemental immunity, nor lowers any elemental resistance', () => {
    const e = resisting({ physical: 110, fire: 110, cold: 40 });
    const world = cursed('amplifyDamage', e);
    expect(isImmune(world, e, 'fire')).toBe(true);
    expect(hit(world, e, 'fire')).toBe(0);
    expect(hit(world, e, 'cold')).toBeCloseTo(60, 10);
  });

  test("Decrepify's -50% takes a 110% physical immune only to 100: still immune; a 105% one to 95", () => {
    const ghost = resisting({ physical: 110 });
    const world = cursed('decrepify', ghost);
    expect(resistance(world, ghost, 'physical')).toBe(100);
    expect(isImmune(world, ghost, 'physical')).toBe(true);
    const softer = resisting({ physical: 105 });
    expect(resistance(cursed('decrepify', softer), softer, 'physical')).toBe(95);
    const bare = resisting({});
    expect(hit(cursed('decrepify', bare), bare, 'physical')).toBeCloseTo(150, 10);
  });

  test('it wears off with the curse', () => {
    const ghost = resisting({ physical: 110 });
    const world = cursed('amplifyDamage', ghost);
    // Its D2 14 s at level 1 (D2's 3 points: skills.txt ln34, HOR-8038), and past them.
    castFor(world, build({}), 15);
    expect(resistance(world, ghost, 'physical')).toBe(110);
  });
});

describe("Lower Resist: D2's -31% to -62% off fire, cold, lightning and poison, at a fifth on an immune", () => {
  test("skills.txt dm56 from 25 to 70 at the D2 level his level is worth: 44% at 1 (4 points) to 62% at 5 (20)", () => {
    expect([1, 2, 3, 4, 5].map(lowerResistOf)).toEqual([44, 52, 57, 61, 62]);
    expect(lowerResistOf(0)).toBe(0);
  });

  test('a 110% fire immune under Lower Resist at 20 points (-62) sits at 98, and takes 2% of the fire', () => {
    const e = resisting({ fire: 110 });
    const world = castWorld('necromancer', [e]);
    world.player.lowerResist = lowerResistOf(5);
    // D2 divides in whole points: -62 / 5 is -12 (the ticket's 97.6% is the unrounded fifth).
    expect(resistance(world, e, 'fire')).toBe(98);
    expect(isImmune(world, e, 'fire')).toBe(false);
    expect(hit(world, e, 'fire')).toBeCloseTo(2, 10);
  });

  test('in full on a monster under 100: a 40% cold one goes to -4%, a 75% poison one to 31%', () => {
    const e = resisting({ cold: 40, poison: 75 });
    const world = castWorld('necromancer', [e]);
    world.player.lowerResist = lowerResistOf(1);
    expect(resistance(world, e, 'cold')).toBe(-4);
    expect(resistance(world, e, 'poison')).toBe(31);
    expect(damageShare(world, e, 'cold')).toBeCloseTo(1.04, 10);
  });

  test('a 100% poison immune at 1 point (-44, a fifth -8) goes to 92: it can be poisoned', () => {
    const e = resisting({ poison: 100 });
    const world = castWorld('necromancer', [e]);
    poison(world, e, 100, 10);
    world.time += 1;
    updateAfflictions(world, 1);
    expect(e.hits).toEqual([]);
    world.player.lowerResist = lowerResistOf(1);
    poison(world, e, 100, 10);
    world.time += 1;
    updateAfflictions(world, 1);
    expect(e.hits.reduce((a, b) => a + b, 0)).toBeCloseTo(8, 10);
  });

  test('it leaves physical and magic alone', () => {
    const e = resisting({ physical: 110, magic: 50 });
    const world = castWorld('necromancer', [e]);
    world.player.lowerResist = lowerResistOf(5);
    expect(resistance(world, e, 'physical')).toBe(110);
    expect(resistance(world, e, 'magic')).toBe(50);
  });

  test('a skill aims past what is immune to it, and at what Lower Resist has broken (HOR-359)', () => {
    const near = resisting({ fire: 110 }, 60, 0);
    const far = resisting({}, 200, 0);
    const world = castWorld('sorceress', [near, far]);
    world.element = 'fire';
    expect(nearestEnemies(world, 1, 450)).toEqual([far]);
    world.player.lowerResist = lowerResistOf(5);
    expect(nearestEnemies(world, 1, 450)).toEqual([near]);
  });
});

describe("Conviction: D2's -min(ln34, 150)% fire, cold and lightning, at a fifth on an immune", () => {
  test('30% and 5% a D2 level: 45% at his level 1 (4 points) to 125% at 5 (20), at most 150%', () => {
    expect([1, 2, 3, 4, 5].map(convictionResist)).toEqual([45, 65, 85, 105, 125]);
    expect(convictionResist(9)).toBe(150);
  });

  /** A world whose hero wears Conviction at `level` (gear's aura, whatever the class), run for a moment. */
  function convicted(level: number, e: Enemy) {
    const world = castWorld('sorceress', [e]);
    wearAuras(world, { conviction: level });
    castFor(world, build({}), 0.1);
    return world;
  }

  test('on a 110% cold immune: at level 1 (-45, a fifth -9) it stays immune at 101; at 5 (-125, -25) it sits at 85', () => {
    const one = resisting({ cold: 110 });
    const w1 = convicted(1, one);
    expect(resistance(w1, one, 'cold')).toBe(101);
    expect(isImmune(w1, one, 'cold')).toBe(true);
    const five = resisting({ cold: 110 });
    const w5 = convicted(5, five);
    expect(resistance(w5, five, 'cold')).toBe(85);
    expect(hit(w5, five, 'cold')).toBeCloseTo(15, 10);
  });

  test('in full on a non-immune: a 40% cold one at level 1 goes to -5%; physical and poison as they were', () => {
    const e = resisting({ physical: 50, cold: 40, poison: 50 });
    const world = convicted(1, e);
    expect(resistance(world, e, 'cold')).toBe(-5);
    expect(hit(world, e, 'cold')).toBeCloseTo(105, 10);
    expect(resistance(world, e, 'physical')).toBe(50);
    expect(resistance(world, e, 'poison')).toBe(50);
  });

  test('its fifth and Lower Resist\'s add up on an immune, each a fifth of its own', () => {
    const e = resisting({ fire: 110 });
    const world = convicted(5, e);
    world.player.lowerResist = lowerResistOf(5);
    // 110 - 25 - 12.
    expect(resistance(world, e, 'fire')).toBe(73);
  });

  test('it lets go of a monster once it is out of the aura', () => {
    const e = resisting({ cold: 40 });
    const world = convicted(1, e);
    e.x = 5000;
    castFor(world, build({}), 0.5);
    expect(resistance(world, e, 'cold')).toBe(40);
  });
});

describe('what lowers a guard, not a resistance, breaks no immunity', () => {
  test('Battle Cry, Inner Sight (afflictions.ts curse: more damage taken) leave a fire immune immune', () => {
    const e = resisting({ fire: 100, cold: 50 });
    const world = castWorld('barbarian', [e]);
    curse(world, e, 0.5, 5);
    expect(isImmune(world, e, 'fire')).toBe(true);
    expect(hit(world, e, 'fire')).toBe(0);
    // What it doesn't resist all of, it takes 50% more of.
    expect(hit(world, e, 'cold')).toBeCloseTo(75, 10);
  });
});

describe("a summon's own blow is physical", () => {
  const def: MinionDef = { group: 'test', anims: null, life: 10, speed: 0, radius: 8, damage: 10, attackRate: 0.2, reach: 60 };

  /** What a summon standing by `e` deals it in two seconds. */
  function struck(e: Dummy) {
    const world = castWorld('necromancer', [e]);
    world.grid.insert(e);
    spawnMinion(world, def, 0, 0);
    for (let t = 0; t < 2; t += 0.05) {
      world.time += 0.05;
      updateMinions(world, 0.05);
    }
    expect(minionsOf(world, 'test')).toHaveLength(1);
    return e.hits;
  }

  test("a monster's physical resistance takes its share: 50% halves each blow", () => {
    const hits = struck(resisting({ physical: 50 }, 30, 0));
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(h).toBeCloseTo(5, 10);
  });

  test('it passes by a physical immune, as the skills aim past theirs', () => {
    expect(struck(resisting({ physical: 110 }, 30, 0))).toEqual([]);
  });
});
