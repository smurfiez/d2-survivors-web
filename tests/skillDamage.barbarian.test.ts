// The character screen's damage for the Barbarian (HOR-222): what skillDamage.ts shows for a skill is what a cast of it
// deals, hit for hit, cast through updateSkills in a world of still monsters (castWorld.ts).
import { describe, expect, test } from 'vitest';
import { startingWeaponAverage } from '../src/game/items.ts';
import { build, expectHits, measure } from './castWorld.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { PASSIVES } from '../src/game/upgrades.ts';

const hero = () => newPlayer('barbarian', {} as HeroView);
// His melee reaches past his body and the monster's: a monster right beside him.
const CLOSE: [number, number] = [30, 0];

describe('the Barbarian: a shown hit is a real hit', () => {
  const cases: [SkillId, number, [number, number]][] = [
    ['doubleSwing', 1, CLOSE],
    ['doubleSwing', 6, CLOSE],
    ['bash', 4, CLOSE],
    ['stun', 3, CLOSE],
    ['leap', 2, [120, 0]],
    ['doubleThrow', 5, [120, 0]],
    ['whirlwind', 3, [120, 0]],
    ['warCry', 4, [120, 0]],
    ['frenzy', 1, CLOSE],
    ['concentrate', 1, CLOSE],
    ['berserk', 1, CLOSE],
    ['leapAttack', 1, [120, 0]],
    ['whirlingAxes', 1, [120, 0]],
  ];
  test.each(cases)('%s at level %i', (id, level, at) => {
    const { cast, hits, shown } = measure('barbarian', build({ [id]: level }), id, { at });
    expect(cast).toBe(true);
    expectHits(hits, shown);
  });

  test("Leap Attack strikes the monster it lands by once, with the whole strike shown (HOR-8669: every monster in the landing)", () => {
    const { hits, shown } = measure('barbarian', build({ leapAttack: 1 }), 'leapAttack', { at: [120, 0] });
    expect(hits).toHaveLength(1);
    expect(hits[0]).toBeCloseTo(shown!.min, 6);
  });

  test('Whirlwind deals a monster at least the hits shown: through it, and standing, spinning out its length on it (HOR-1235)', () => {
    const { hits, shown } = measure('barbarian', build({ whirlwind: 3 }), 'whirlwind', { at: [120, 0] });
    expect(hits.length).toBeGreaterThanOrEqual(shown!.hits);
    for (const hit of hits) expect(hit).toBeCloseTo(shown!.min, 6);
  });

  test('synergies, Throwing Mastery and +skills reach the hit as they reach the cast', () => {
    const player = hero();
    PASSIVES.throwingMastery.apply(player, 2, 0);
    player.allSkills = 1;
    const learned = build({ doubleThrow: 3, doubleSwing: 4 }, { throwingMastery: 2 });
    const { hits, shown } = measure('barbarian', learned, 'doubleThrow', { player, at: [120, 0] });
    expectHits(hits, shown);
    expect(shown!.level).toBe(4);
    expect(shown!.synergy).toBeGreaterThan(0);
    // Under D2's recipe (HOR-6337) Throwing Mastery's +% joins the axe's one sum (weaponRecipe.test.ts works it out).
    const plain = shownDamage(hero(), build({ doubleThrow: 4 }), { id: 'doubleThrow', level: 4 })!;
    expect(shown!.min).toBeGreaterThan(plain.min);
  });

  test("a weapon skill's hit grows with the weapon's damage and +% damage, shown and dealt alike", () => {
    const plain = measure('barbarian', build({ bash: 4 }), 'bash', { at: CLOSE });
    const player = hero();
    // A weapon of twice the damage and +20% damage, D2's recipe's base and its sum (HOR-6337).
    player.blow = { average: 0, flat: 0, physical: 0, elements: {}, attackDamage: 0, elementDamage: 0, d2: { physical: 2 * startingWeaponAverage('barbarian'), offED: 0 } };
    player.might = 1.2;
    const armed = measure('barbarian', build({ bash: 4 }), 'bash', { player, at: CLOSE });
    expectHits(armed.hits, armed.shown);
    // Less than doubled: Bash's own flat damage comes after the sum, as D2's (weaponRecipe.test.ts works it out).
    expect(armed.shown!.min / plain.shown!.min).toBeGreaterThan(1.5);
    expect(armed.hits[0] / plain.hits[0]).toBeCloseTo(armed.shown!.min / plain.shown!.min, 9);
  });

  test('his blows crit: a sure crit doubles every hit, and per second counts crits at their chance', () => {
    const player = hero();
    strikeStats(player).crit = 1;
    const { hits, shown } = measure('barbarian', build({ bash: 2 }), 'bash', { player, at: CLOSE });
    expect(hits.length).toBeGreaterThan(0);
    for (const hit of hits) expect(hit).toBeCloseTo(shown!.min * 2, 6);
    expect(shown!.crit).toBe(1);
    const some = hero();
    strikeStats(some).crit = 0.25;
    const at = shownDamage(some, build({ doubleThrow: 3 }), { id: 'doubleThrow', level: 3 })!;
    const none = shownDamage(hero(), build({ doubleThrow: 3 }), { id: 'doubleThrow', level: 3 })!;
    expect(at.perSecond! / none.perSecond!).toBeCloseTo(1.25, 6);
  });

  test('his warcries that only buff, scare or curse show no damage', () => {
    for (const id of ['howl', 'taunt', 'shout', 'battleCry', 'grimWard', 'battleOrders', 'battleCommand'] as SkillId[]) {
      expect(shownDamage(hero(), build({ [id]: 1 }), { id, level: 1 })).toBeNull();
    }
  });
});
