// The character screen's damage for the Assassin (HOR-222): what skillDamage.ts shows for a skill is what a cast of it
// deals, hit for hit, cast through updateSkills in a world of still monsters (castWorld.ts).
import { describe, expect, test } from 'vitest';
import { startingWeaponAverage } from '../src/game/items.ts';
import { build, castOnce, castWorld, dummy, expectHits, measure } from './castWorld.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import { masterHit, warriorHit } from '../src/game/classes/assassin.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { seedRandom } from './random.ts';
import { FCR_RATE_CAP, FCR_RATE_CEILING, PAST_CAP } from '../src/game/fcr.ts';

const hero = () => newPlayer('assassin', {} as HeroView);
/** Close enough for her claws and kicks. */
const BESIDE: [number, number] = [40, 0];

describe('the Assassin: a shown hit is a real hit', () => {
  const cases: [SkillId, number, [number, number]?][] = [
    ['fireTrauma', 1],
    ['fireTrauma', 6],
    ['chargedBoltSentry', 3],
    ['bladeSentinel', 2],
    ['tigerStrike', 3, BESIDE],
    ['cobraStrike', 2, BESIDE],
    ['fistsOfFire', 4, BESIDE],
    ['dragonTalon', 8, BESIDE],
    ['psychicHammer', 3],
    // Evolutions.
    ['wakeOfFireSentry', 1],
    ['infernoSentry', 1],
    ['lightningSentry', 1],
    ['deathSentry', 1],
    ['bladeFury', 1],
    ['bladeShield', 1, BESIDE],
    ['clawsOfThunder', 1, BESIDE],
    ['bladesOfIce', 1, BESIDE],
    ['dragonClaw', 1, BESIDE],
    ['dragonTail', 1, BESIDE],
    ['dragonFlight', 1],
    ['mindBlast', 1],
  ];
  test.each(cases)('%s at level %i', (id, level, at) => {
    const { cast, hits, shown } = measure('assassin', build({ [id]: level }), id, { at });
    expect(cast).toBe(true);
    expectHits(hits, shown);
  });

  test("Blade Fury's blades reach a small monster whatever their spread (HOR-890)", () => {
    // Aimed from her feet but thrown from her hands, they flew 20 px above the line to it and all six missed a Fallen's
    // size now and then: the flaky "bladeFury at level 1".
    for (let seed = 1; seed <= 200; seed++) {
      seedRandom(seed);
      const { hits, shown } = measure('assassin', build({ bladeFury: 1 }), 'bladeFury');
      expect(hits, `seed ${seed}`).toHaveLength(shown!.hits);
    }
  });

  test("Shock Web's ticks on a monster in its webs", () => {
    // A big monster, so a web lands on it wherever the spread throws them.
    const target = dummy(120, 0, 70);
    const world = castWorld('assassin', [target]);
    const learned = build({ shockField: 4 });
    const shown = shownDamage(world.player, learned, { id: 'shockField', level: 4 });
    expect(castOnce(world, learned, 'shockField', 6)).toBe(true);
    expectHits(target.hits, shown);
  });

  test("Phoenix Strike's blow lands first, as shown; its charge's meteor comes on top", () => {
    const { hits, shown } = measure('assassin', build({ royalStrike: 1 }), 'royalStrike', { at: BESIDE });
    expect(hits[0]).toBeCloseTo(shown!.min, 6);
  });

  test("Dragon Tail's mark takes its kick and its fire, the two ends of what's shown", () => {
    const { hits, shown } = measure('assassin', build({ dragonTail: 1 }), 'dragonTail', { at: BESIDE });
    expect(hits).toHaveLength(2);
    expect(Math.min(...hits)).toBeCloseTo(shown!.min, 6);
    expect(Math.max(...hits)).toBeCloseTo(shown!.max, 6);
  });

  test('her shadows strike on their own clock (they need her art to stand, so their hooks are read alone)', () => {
    const player = hero();
    player.might = 1.4;
    const warrior = shownDamage(player, build({ shadowWarrior: 5 }), { id: 'shadowWarrior', level: 5 })!;
    expect(warrior.min).toBeCloseTo(warriorHit({ player, synergy: 1 }, 5), 6);
    expect(warrior.recharge).toBeNull();
    const master = shownDamage(player, build({ shadowMaster: 1 }), { id: 'shadowMaster', level: 1 })!;
    expect(master.min).toBeCloseTo(masterHit({ player, synergy: 1 }, 1), 6);
    expect(master.perSecond).toBeGreaterThan(warrior.perSecond!);
  });

  test("a claw of twice the damage doubles a claw skill's shown hit, and its real hits with it (D2's recipe, HOR-6337)", () => {
    const plain = measure('assassin', build({ tigerStrike: 3 }), 'tigerStrike', { at: BESIDE });
    const player = hero();
    player.blow = { average: 0, flat: 0, physical: 0, elements: {}, attackDamage: 0, elementDamage: 0, d2: { physical: 2 * startingWeaponAverage('assassin'), offED: 0 } };
    const armed = measure('assassin', build({ tigerStrike: 3 }), 'tigerStrike', { at: BESIDE, player });
    expectHits(armed.hits, armed.shown);
    expect(armed.shown!.min / plain.shown!.min).toBeCloseTo(2, 6);
    // Fire Blast is a spell: the claw leaves it be.
    const blast = shownDamage(player, build({ fireTrauma: 3 }), { id: 'fireTrauma', level: 3 })!;
    expect(blast.min).toBeCloseTo(shownDamage(hero(), build({ fireTrauma: 3 }), { id: 'fireTrauma', level: 3 })!.min, 6);
  });

  test('synergies raise what Fire Blast shows as they raise what it deals', () => {
    const { hits, shown } = measure('assassin', build({ fireTrauma: 4, chargedBoltSentry: 3, shockField: 2 }), 'fireTrauma');
    expectHits(hits, shown);
    expect(shown!.synergy).toBeGreaterThan(0);
  });

  test('her blows crit at her chance; her bombs never do; the traps are capped by five standing', () => {
    const player = hero();
    strikeStats(player).crit = 0.25;
    const claw = shownDamage(player, build({ dragonClaw: 1 }), { id: 'dragonClaw', level: 1 })!;
    const plain = shownDamage(hero(), build({ dragonClaw: 1 }), { id: 'dragonClaw', level: 1 })!;
    expect(claw.crit).toBe(0.25);
    expect(claw.perSecond! / plain.perSecond!).toBeCloseTo(1.25, 6);
    expect(shownDamage(player, build({ fireTrauma: 3 }), { id: 'fireTrauma', level: 3 })!.crit).toBe(0);
    // However many hastes she stacks, five Wakes of Fire send out no more than five waves every WAKE_EVERY; and since
    // HOR-746 she casts no faster than the cap (fcr.ts castShare, 200 since HOR-1272, a ceiling of 250 past it at half
    // since HOR-4166), which keeps her under five.
    const quick = hero();
    quick.castSpeed = 0.01;
    const wake = shownDamage(quick, build({ wakeOfFireSentry: 1 }), { id: 'wakeOfFireSentry', level: 1 })!;
    expect(wake.perSecond! / wake.min).toBeLessThanOrEqual(5 / (17 / 25) + 1e-9);
    const capped = hero();
    capped.castSpeed = 100 / (FCR_RATE_CAP + (FCR_RATE_CEILING - FCR_RATE_CAP) / PAST_CAP);
    const atCap = shownDamage(capped, build({ wakeOfFireSentry: 1 }), { id: 'wakeOfFireSentry', level: 1 })!;
    expect(wake.perSecond).toBeCloseTo(atCap.perSecond!, 9);
  });
});
