// HOR-1524: the Amazon's Power Strike, Charged Strike and Lightning Strike thrust with her weapon, as D2's (skills.txt
// SrcDam 128) and add their lightning to the blow: a lightning immune takes the weapon's physical part, a physical
// immune the lightning part, and a monster resisting neither the two together. Their bolts and chain stay lightning.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { weaponHit } from '../src/game/weaponRecipe.ts';
import { chargedStrikeShare, lightningStrikeShare, powerStrikeShare, thrustShare } from '../src/game/classes/amazon.ts';
import { newPlayer } from '../src/game/player.ts';
import { strikeStats } from '../src/game/strikes.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { Element, Player } from '../src/game/types.ts';

/** A monster in her spear's reach immune to `immune`, or to nothing. */
function foe(...immune: Element[]): Dummy {
  const e = dummy(40, 0);
  e.type = { ...e.type, resists: Object.fromEntries(immune.map((el) => [el, 110])), immune };
  return e;
}

/** An Amazon who never critically strikes, so each hit is the thrust's own. */
function amazon(): Player {
  const player = newPlayer('amazon', {} as HeroView);
  Object.assign(strikeStats(player), { crit: 0, deadly: 0 });
  return player;
}

/** The hits one cast of `id` deals to `e`. */
function thrustAt(id: SkillId, e: Dummy, level = 1) {
  const world = castWorld('amazon', [e], amazon());
  expect(castOnce(world, build({ [id]: level }), id, 2)).toBe(true);
  return e.hits;
}

const SHARES: [SkillId, number, (p: Player, l: number) => number][] = [
  ['powerStrike', 4, powerStrikeShare],
  ['chargedStrike', 1, chargedStrikeShare],
  ['lightningStrike', 1, lightningStrikeShare],
];

describe("the Amazon's lightning thrusts carry her weapon's physical blow (HOR-1524)", () => {
  test.each(SHARES)("%s's thrust deals its physical part to a lightning immune, its lightning part to a physical immune, both to the rest", (id, level, share) => {
    const [neutral] = thrustAt(id, foe(), level);
    const [physical] = thrustAt(id, foe('lightning'), level);
    const [lightning] = thrustAt(id, foe('physical'), level);
    expect(physical).toBeGreaterThan(0);
    expect(lightning).toBeGreaterThan(0);
    expect(physical + lightning).toBeCloseTo(neutral, 6);
    // The physical part is her weapon's blow by D2's recipe (weaponRecipe.ts weaponHit, HOR-6337), its lightning the
    // thrust's share at her lightning's power as before.
    const caster = { player: amazon(), synergy: 1 };
    expect(physical).toBeCloseTo(weaponHit(caster, { percent: 0, synergy: 0 }), 6);
    expect(share(caster.player, level)).toBeLessThan(1);
  });

  test("Charged Strike's bolts and Lightning Strike's chain stay lightning: a lightning immune takes the thrust alone", () => {
    expect(thrustAt('chargedStrike', foe('lightning'))).toHaveLength(1);
    // Its bolts strike the monster it struck too.
    expect(thrustAt('chargedStrike', foe('physical')).length).toBeGreaterThan(1);
    const mark = foe('lightning');
    const beside = foe('lightning');
    beside.x = 60;
    const world = castWorld('amazon', [mark, beside], amazon());
    castOnce(world, build({ lightningStrike: 1 }), 'lightningStrike', 2);
    expect(mark.hits.length + beside.hits.length).toBe(1);
  });

  test('a lightning immune alone in reach takes Power Strike; one immune to both its parts is passed over', () => {
    expect(castOnce(castWorld('amazon', [foe('lightning')], amazon()), build({ powerStrike: 1 }), 'powerStrike', 2)).toBe(true);
    expect(castOnce(castWorld('amazon', [foe('lightning', 'physical')], amazon()), build({ powerStrike: 1 }), 'powerStrike', 2)).toBe(false);
  });

  test("the share is D2's: the worn weapon's blow against the skill's lightning, her first javelin's with none", () => {
    const player = amazon();
    // A Javelin's 1-5 against Power Strike's 1-16 at level 1: 3 of 11.5.
    expect(thrustShare(player, 8.5)).toBeCloseTo(3 / 11.5, 6);
    // A Matriarchal Javelin of +175%, against Power Strike's 1-646 at 20 points.
    player.blow = { average: 42, flat: 0, physical: 115.5, elements: {} };
    expect(powerStrikeShare(player, 8)).toBeCloseTo(115.5 / (115.5 + 323.5), 6);
    // Lightning Strike's +20% on the blow.
    expect(lightningStrikeShare(player)).toBeCloseTo(138.6 / (138.6 + 148), 6);
  });
});
