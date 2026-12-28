// The character screen's damage for the Amazon (HOR-222): what skillDamage.ts shows for a skill is what a cast of it
// deals, hit for hit, cast through updateSkills in a world of still monsters (castWorld.ts).
import { describe, expect, test } from 'vitest';
import { startingWeaponAverage } from '../src/game/items.ts';
import { build, expectHits, measure } from './castWorld.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import { valkyrieHit } from '../src/game/classes/amazon.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { strikeStats } from '../src/game/strikes.ts';

const hero = () => newPlayer('amazon', {} as HeroView);
/** Close enough for her spear. */
const BESIDE: [number, number] = [40, 0];

describe('the Amazon: a shown hit is a real hit', () => {
  const cases: [SkillId, number, [number, number]?][] = [
    ['magicArrow', 1],
    ['magicArrow', 6],
    ['fireArrow', 3],
    ['coldArrow', 4],
    ['explodingArrow', 2],
    ['multipleShot', 3],
    ['guidedArrow', 2],
    ['jab', 4, BESIDE],
    ['powerStrike', 3, BESIDE],
    ['impale', 2, BESIDE],
    ['lightningBolt', 3],
    // Evolutions.
    ['iceArrow', 1],
    ['strafe', 1],
    ['fend', 1, BESIDE],
    ['chargedStrike', 1, BESIDE],
    ['lightningStrike', 1, BESIDE],
    ['lightningFury', 1],
    ['freezingArrow', 1],
    ['seekerArrow', 1],
  ];
  test.each(cases)('%s at level %i', (id, level, at) => {
    const { cast, hits, shown } = measure('amazon', build({ [id]: level }), id, { at });
    expect(cast).toBe(true);
    expectHits(hits, shown);
  });

  test("Charged Strike's hover counts what its mark takes: the thrust and every bolt (HOR-6121)", () => {
    const { hits, shown } = measure('amazon', build({ chargedStrike: 1 }), 'chargedStrike', { at: BESIDE, seconds: 1.5 });
    expect(shown!.landed).toBe(hits.length);
    expect(hits).toHaveLength(8);
  });

  test("Exploding Arrow's mark takes its arrow and its blast, the two ends of what's shown", () => {
    const { hits, shown } = measure('amazon', build({ explodingArrow: 3 }), 'explodingArrow');
    expect(hits).toHaveLength(2);
    expect(Math.min(...hits)).toBeCloseTo(shown!.min, 6);
    expect(Math.max(...hits)).toBeCloseTo(shown!.max, 6);
  });

  test("Poison Javelin: the javelin's hit, then at least a full dose of its poison", () => {
    const { hits, shown } = measure('amazon', build({ poisonJavelin: 3 }), 'poisonJavelin', { seconds: 6 });
    expect(hits[0]).toBeCloseTo(shown!.min, 6);
    const poison = hits.slice(1).reduce((a, b) => a + b, 0);
    expect(poison).toBeGreaterThanOrEqual(shown!.max - 1e-6);
    expect(shown!.crit).toBe(0);
  });

  test("the Valkyrie's thrust, on her own clock (she needs her art to be summoned, so her hook is read alone)", () => {
    const player = hero();
    player.might = 1.3;
    const shown = shownDamage(player, build({ valkyrie: 4 }), { id: 'valkyrie', level: 4 })!;
    expect(shown.min).toBeCloseTo(valkyrieHit({ player, synergy: 1 }, 4), 6);
    expect(shown.recharge).toBeNull();
    expect(shown.perSecond).toBeGreaterThan(shown.min);
  });

  test("a weapon of twice the damage doubles a weapon skill's shown hit, and its real hits with it (D2's recipe, HOR-6337)", () => {
    const plain = measure('amazon', build({ jab: 3 }), 'jab', { at: BESIDE });
    const player = hero();
    player.blow = { average: 0, flat: 0, physical: 0, elements: {}, attackDamage: 0, elementDamage: 0, d2: { physical: 2 * startingWeaponAverage('amazon'), offED: 0 } };
    const armed = measure('amazon', build({ jab: 3 }), 'jab', { at: BESIDE, player });
    expectHits(armed.hits, armed.shown);
    expect(armed.shown!.min / plain.shown!.min).toBeCloseTo(2, 6);
    expect(armed.shown!.perSecond! / plain.shown!.perSecond!).toBeCloseTo(2, 6);
  });

  test('synergies raise what Fire Arrow shows as they raise what it deals', () => {
    const learned = build({ fireArrow: 4, explodingArrow: 3 });
    const { hits, shown } = measure('amazon', learned, 'fireArrow');
    expectHits(hits, shown);
    expect(shown!.synergy).toBeGreaterThan(0);
  });

  test('her arrows and thrusts crit at her chance; poison never does', () => {
    const player = hero();
    strikeStats(player).crit = 0.2;
    const magic = shownDamage(player, build({ magicArrow: 3 }), { id: 'magicArrow', level: 3 })!;
    const plain = shownDamage(hero(), build({ magicArrow: 3 }), { id: 'magicArrow', level: 3 })!;
    expect(magic.crit).toBe(0.2);
    expect(magic.perSecond! / plain.perSecond!).toBeCloseTo(1.2, 6);
    expect(shownDamage(player, build({ plagueJavelin: 1 }), { id: 'plagueJavelin', level: 1 })!.crit).toBe(0);
  });
});
