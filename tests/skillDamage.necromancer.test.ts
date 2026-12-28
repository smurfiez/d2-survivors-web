// The Necromancer's damage on the character screen (HOR-222): what skillDamage.ts shows for a skill is what a cast of it
// deals, hit for hit, cast through updateSkills in a world of still monsters (castWorld.ts): his bone spells, his
// poison (a second of it, as the screen shows it, is what a monster loses over 60 frames of it) and his summons' blows.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build, castOnce, castWorld, dummy, expectHits, measure } from './castWorld.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import { AROUND } from '../src/game/classes/kit.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { PASSIVES } from '../src/game/upgrades.ts';
import { drawFrom } from './random.ts';

/** castWorld.ts's frame. */
const DT = 1 / 60;
const hero = () => newPlayer('necromancer', {} as HeroView);

/** The poison a monster took, frame by frame: each a frame's worth of `dps`; and as many as `seconds` of it. */
function expectPoison(hits: number[], dps: number, seconds: number) {
  const ticks = hits.filter((h) => Math.abs(h - dps * DT) < 1e-6);
  expect(ticks.length).toBeGreaterThan(0);
  // The frame the poison lands on and the last can fall either side.
  expect(Math.abs(ticks.length - Math.round(seconds / DT))).toBeLessThanOrEqual(2);
  return hits.filter((h) => Math.abs(h - dps * DT) >= 1e-6);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the Necromancer: a shown hit is a real hit', () => {
  const cases: [SkillId, number, [number, number]?, number?][] = [
    ['teeth', 1],
    ['teeth', 6],
    ['boneSpear', 1],
    ['boneSpirit', 1],
    ['raiseSkeleton', 3, [120, 0], 5],
    ['clayGolem', 2, [80, 0], 5],
    ['bloodGolem', 1, [80, 0], 5],
    ['fireGolem', 1, [80, 0], 5],
    ['revive', 1, [120, 0], 5],
  ];
  test.each(cases)('%s at level %i', (id, level, at, seconds) => {
    const { cast, hits, shown } = measure('necromancer', build({ [id]: level }), id, { at, seconds });
    expect(cast).toBe(true);
    // Fire Golem's Holy Fire burns for half a blow, now and then, on top of its blows.
    expectHits(id === 'fireGolem' ? hits.filter((h) => Math.abs(h - shown!.min * 0.5) > 1e-6) : hits, shown);
  });

  test("a skeletal mage's bolt, of the element it was raised with", () => {
    // Its first bolt: fire (MAGE_BOLTS[0]), so it hits rather than poisons.
    drawFrom(() => 0.1);
    const player = hero();
    player.mastery.fire = 1.4;
    const { cast, hits, shown } = measure('necromancer', build({ raiseSkeletalMage: 4 }), 'raiseSkeletalMage', { player, seconds: 5 });
    expect(cast).toBe(true);
    expect(shown!.max).toBeCloseTo(shown!.min * 1.4, 6);
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(h).toBeCloseTo(shown!.max, 6);
  });

  test("Poison Dagger's poison: a second of it as shown, on each monster it stabs", () => {
    const { cast, hits, shown } = measure('necromancer', build({ poisonDagger: 4 }), 'poisonDagger', { at: [60, 0], seconds: 7 });
    expect(cast).toBe(true);
    // D2's length at level 4's 10 points, 5.6 s of poison (HOR-7947), and one stab on top.
    expect(expectPoison(hits, shown!.min, 5.6)).toHaveLength(1);
    expect(shown!.perSecond).toBeCloseTo(shown!.min * 3, 6);
  });

  test("Poison Nova's poison", () => {
    const { cast, hits, shown } = measure('necromancer', build({ poisonNova: 1 }), 'poisonNova', { seconds: 4 });
    expect(cast).toBe(true);
    expect(expectPoison(hits, shown!.min, 3)).toHaveLength(0);
  });

  test("Poison Nova's ring poisons every monster in it, counted on AROUND more as an area's are (HOR-934)", () => {
    const ring = [dummy(120, 0), dummy(-100, 40), dummy(0, -150), dummy(60, 160), dummy(-180, -60)];
    const player = hero();
    const learned = build({ poisonNova: 1 });
    const shown = shownDamage(player, learned, { id: 'poisonNova', level: 1 })!;
    expect(castOnce(castWorld('necromancer', ring, player), learned, 'poisonNova', 4)).toBe(true);
    for (const d of ring) expect(expectPoison(d.hits, shown.min, 3)).toHaveLength(0);
    // A second of it on the monster it reaches and on AROUND others: it was counted on the one alone.
    expect(shown.perSecond).toBeCloseTo(shown.min * (1 + AROUND), 6);
  });

  test("Poison Explosion's cloud, from a corpse beside the monster", () => {
    const target = dummy(120, 0);
    // A monster just slain beside it (necromancer.ts collectCorpses notes it on his first update).
    const slain = dummy(140, 10);
    slain.life = 0;
    slain.dead = true;
    const player = hero();
    const world = castWorld('necromancer', [target, slain], player);
    const learned = build({ poisonExplosion: 2 });
    const shown = shownDamage(player, learned, { id: 'poisonExplosion', level: 2 })!;
    // His update notes the corpse before the cast looks for it (castOnce tries the cast on its first frame only).
    kitFor('necromancer')!.update!(world, DT);
    world.time += DT;
    // D2's length at its 20 points and a level past them, 11.2 s (HOR-7947).
    expect(shown.hits).toBeCloseTo(11.2, 9);
    expect(castOnce(world, learned, 'poisonExplosion', 13)).toBe(true);
    expect(expectPoison(target.hits, shown.min, shown.hits)).toHaveLength(0);
  });

  test('Strength and Bone Wall raise the shown hit as they raise the cast', () => {
    const plain = measure('necromancer', build({ teeth: 3 }), 'teeth');
    const player = hero();
    player.might = 1.5;
    PASSIVES.boneWall.apply(player, 1, 0);
    const strong = measure('necromancer', build({ teeth: 3 }, { boneWall: 1 }), 'teeth', { player });
    expectHits(strong.hits, strong.shown);
    // Bone Wall is a Teeth synergy too.
    expect(strong.shown!.synergy).toBeGreaterThan(0);
    expect(strong.shown!.min).toBeCloseTo(plain.shown!.min * 1.5 * 1.1 * (1 + strong.shown!.synergy), 6);
    // Bone Spear's synergy from Teeth comes in as it's cast.
    const spear = measure('necromancer', build({ boneSpear: 1, teeth: 4 }), 'boneSpear');
    expectHits(spear.hits, spear.shown);
    expect(spear.shown!.synergy).toBeGreaterThan(0);
  });

  test('Skeleton Mastery raises his skeletons as they are raised', () => {
    const player = hero();
    PASSIVES.skeletonMastery.apply(player, 1, 0);
    const plain = shownDamage(hero(), build({ raiseSkeleton: 2 }), { id: 'raiseSkeleton', level: 2 })!;
    const { hits, shown } = measure('necromancer', build({ raiseSkeleton: 2 }, { skeletonMastery: 1 }), 'raiseSkeleton', { player, seconds: 5 });
    expectHits(hits, shown);
    expect(shown!.min).toBeCloseTo(plain.min * 1.2, 6);
  });

  test("summons' blows never crit; they come as fast as the summons he keeps strike", () => {
    const shown = shownDamage(hero(), build({ raiseSkeleton: 4 }), { id: 'raiseSkeleton', level: 4 })!;
    expect(shown.crit).toBe(0);
    expect(shown.recharge).toBeNull();
    // Five skeletons at level 4 (D2's petmax at 10 points, HOR-1267), a blow each 0.75 s.
    expect(shown.perSecond).toBeCloseTo((shown.min * 5) / 0.75, 6);
  });

  test('curses, Bone Prison and Corpse Explosion show no damage', () => {
    for (const id of ['amplifyDamage', 'ironMaiden', 'bonePrison', 'corpseExplosion', 'decrepify', 'attract'] as SkillId[]) {
      expect(shownDamage(hero(), build({ [id]: 1 }), { id, level: 1 })).toBeNull();
    }
  });
});
