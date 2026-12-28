// The character screen's damage (HOR-222): what skillDamage.ts shows for a skill is what a cast of it deals, hit for
// hit, cast through updateSkills in a world of still monsters (castWorld.ts); and gear that raises a skill's damage
// raises what's shown by as much.
import { describe, expect, test } from 'vitest';
import { seedRandom } from './random.ts';
import { build, expectHits, measure } from './castWorld.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { PASSIVES } from '../src/game/upgrades.ts';
import { fireBoltDamage } from '../src/game/classes/sorceress.ts';

describe('the Sorceress: a shown hit is a real hit', () => {
  const cases: [SkillId, number][] = [
    ['fireBolt', 1],
    ['fireBolt', 8],
    ['iceBolt', 5],
    ['chargedBolt', 3],
    ['nova', 4],
    ['frostNova', 2],
    ['iceBlast', 6],
    ['lightning', 7],
    ['fireBall', 1],
    ['glacialSpike', 1],
    ['thunderStorm', 1],
  ];
  test.each(cases)('%s at level %i', (id, level) => {
    // A fixed seed: Charged Bolt's sparks fan out at random, and a wide fan can miss a lone monster.
    seedRandom(level * 31 + id.length);
    const { cast, hits, shown } = measure('sorceress', build({ [id]: level }), id);
    expect(cast).toBe(true);
    expectHits(hits, shown);
  });

  test('synergies, gear, passives and +skills raise the hit as they raise the cast', () => {
    const player = newPlayer('sorceress', {} as HeroView);
    player.might = 1.5;
    player.mastery.lightning = 1.3;
    player.allSkills = 2;
    const { hits, shown } = measure('sorceress', build({ lightning: 4, chargedBolt: 5, nova: 3 }), 'lightning', { player });
    expectHits(hits, shown);
    expect(shown!.level).toBe(6);
    expect(shown!.synergy).toBeCloseTo(0.8, 6);
    // Enchant, a passive kept off the Player (sorceress.ts her()), raises her fire as it's cast.
    const fiery = newPlayer('sorceress', {} as HeroView);
    PASSIVES.enchant.apply(fiery, 2, 0);
    const fire = measure('sorceress', build({ fireBolt: 3 }, { enchant: 2 }), 'fireBolt', { player: fiery });
    expectHits(fire.hits, fire.shown);
    expect(fire.shown!.min).toBeCloseTo(fireBoltDamage(3) * 1.16, 6);
  });

  // HOR-4161: a crit doubles a hit's physical part, as D2's, and Ice Blast's bolts are all cold. They crit before.
  test("Ice Blast's bolts never crit, through fire() as they go, and per second counts none", () => {
    const player = newPlayer('sorceress', {} as HeroView);
    strikeStats(player).crit = 0.25;
    const shown = shownDamage(player, build({ iceBlast: 3 }), { id: 'iceBlast', level: 3 })!;
    const plain = shownDamage(newPlayer('sorceress', {} as HeroView), build({ iceBlast: 3 }), { id: 'iceBlast', level: 3 })!;
    expect(shown.crit).toBe(0);
    expect(shown.perSecond! / plain.perSecond!).toBeCloseTo(1, 6);
    // Nor Fire Bolt's shoot().
    expect(shownDamage(player, build({ fireBolt: 3 }), { id: 'fireBolt', level: 3 })!.crit).toBe(0);
  });
});
