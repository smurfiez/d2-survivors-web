// HOR-8669: the skills and passives players skip, made wanted (the owner, 26 Nov). Each by the review's order: the
// Paladin's spells at the casters' +skills rate (casterDamage.test.ts holds the rates), Vitality and Replenish Life
// growing with her maximum life, the Assassin's traps arming on the pile, the Druid's summons growing with +skills,
// War Cry and Leap Attack on the pile, Howl's and Terror's fear toward the Lure.
import { describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts before the class modules, as the game does.
import { build, castOnce, castWorld, dummy, measure } from './castWorld.ts';
import { trapsOf } from '../src/game/classes/assassin.ts';
import { wardsOf } from '../src/game/classes/barbarian.ts';
import { luresOf } from '../src/game/classes/necromancer.ts';
import { gearD2Levels, weaponGearD2Levels } from '../src/game/classes/d2Damage.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { baseLife, keepGearLife, liveRegen } from '../src/game/life.ts';
import { newPlayer } from '../src/game/player.ts';
import { CARD_LIFE_PERCENT, CARD_REGEN, CARD_REGEN_SHARE, syncPassives } from '../src/game/upgrades.ts';

describe("the Paladin's spells at the casters' rate (HOR-8669)", () => {
  test('his spells take 4 D2 levels a gear level, his weapon skills keep 2.5', () => {
    expect(gearD2Levels('paladin')).toBe(4);
    expect(weaponGearD2Levels('paladin')).toBe(2.5);
  });
});

describe('Vitality and Replenish Life grow with her maximum life (HOR-8669)', () => {
  test("Vitality's 5 levels: +100 life and +15% of her own life, D2's Increase Maximum Life", () => {
    const p = newPlayer('barbarian', {} as HeroView);
    const before = p.maxLife;
    syncPassives(p, { vitality: 5 });
    // Its share is lent where gear's is, as the run's frame does (life.ts keepGearLife).
    keepGearLife(p);
    const own = baseLife(p);
    expect(p.maxLife - before).toBeCloseTo(100 + Math.round(own * (5 * CARD_LIFE_PERCENT) / 100), 0);
  });

  test('unlearned (a run reset), Vitality takes its share back at once', () => {
    const p = newPlayer('amazon', {} as HeroView);
    const before = p.maxLife;
    syncPassives(p, { vitality: 5 });
    keepGearLife(p);
    syncPassives(p, {});
    expect(p.maxLife).toBeCloseTo(before, 6);
  });

  test("Replenish Life's 5 levels: 2.5 life a second and 1% of her maximum life", () => {
    const p = newPlayer('sorceress', {} as HeroView);
    const before = liveRegen(p);
    syncPassives(p, { replenish: 5 });
    expect(liveRegen(p) - before).toBeCloseTo(5 * CARD_REGEN + 5 * CARD_REGEN_SHARE * p.maxLife, 6);
    // A hero with ten times the life regains ten times the share.
    p.maxLife *= 10;
    expect(liveRegen(p) - before).toBeCloseTo(5 * CARD_REGEN + 5 * CARD_REGEN_SHARE * p.maxLife, 6);
  });
});

describe("the Assassin's traps arm on the pile (HOR-8669)", () => {
  test('a sentry goes down in the middle of the thickest pack, not by the stray nearest her', () => {
    const stray = dummy(80, 0);
    const pile = Array.from({ length: 12 }, (_, i) => dummy(240 + (i % 4) * 12, -20 + Math.floor(i / 4) * 20));
    const world = castWorld('assassin', [stray, ...pile]);
    castOnce(world, build({ lightningSentry: 1 }), 'lightningSentry', 0.2);
    const [trap] = trapsOf(world);
    expect(trap).toBeDefined();
    expect(Math.hypot(trap.x - 258, trap.y)).toBeLessThan(40);
  });
});

describe('War Cry and Leap Attack on the pile (HOR-8669)', () => {
  test("War Cry's blow is a share of his weapon now: an axe of twice the damage roars about twice as hard", () => {
    const blowOf = (physical: number) => {
      const player = newPlayer('barbarian', {} as HeroView);
      player.blow = { average: physical, flat: 0, physical, elements: {}, d2: { physical, offED: 0 } };
      const e = dummy(40, 0);
      castOnce(castWorld('barbarian', [e], player), build({ warCry: 8 }), 'warCry', 0.5);
      return e.hits[0];
    };
    expect(blowOf(40) / blowOf(20)).toBeGreaterThan(1.9);
  });

  test('Leap Attack strikes every monster where it lands with the whole strike', () => {
    const { shown } = measure('barbarian', build({ leapAttack: 1 }), 'leapAttack', { at: [120, 0] });
    const pack = [dummy(120, 0), dummy(140, 20), dummy(140, -20), dummy(160, 0)];
    castOnce(castWorld('barbarian', pack), build({ leapAttack: 1 }), 'leapAttack', 2);
    for (const e of pack) expect(e.hits[0]).toBeCloseTo(shown!.min, 0);
  });
});

describe("Howl's and Terror's frightened run to the Lure (HOR-8669)", () => {
  test("with Grim Ward's Lure standing, Howl's frightened run to its totem, not away from him", () => {
    const crowd = Array.from({ length: 8 }, (_, i) => dummy(Math.cos(i) * 60, Math.sin(i) * 60));
    const pack = Array.from({ length: 6 }, (_, i) => dummy(260 + (i % 3) * 14, -14 + Math.floor(i / 3) * 28));
    const world = castWorld('barbarian', [...crowd, ...pack]);
    world.player.skillMods = { grimWard: 'lure' };
    castOnce(world, build({ grimWard: 8 }), 'grimWard', 0.2);
    const [ward] = wardsOf(world);
    expect(ward?.mod).toBe('lure');
    world.player.life = world.player.maxLife * 0.3;
    castOnce(world, build({ howl: 8 }), 'howl', 0.1);
    // Each frightened monster heads for the totem.
    for (const e of crowd) {
      const to = { x: ward.x - e.x, y: ward.y - e.y };
      const n = Math.hypot(to.x, to.y);
      expect((e.heading!.x * to.x + e.heading!.y * to.y) / n).toBeGreaterThan(0.9);
    }
  });

  test("with Attract's Lure standing, Terror's frightened run to it", () => {
    const near = Array.from({ length: 5 }, (_, i) => dummy(70 + i * 6, 10));
    const far = Array.from({ length: 6 }, (_, i) => dummy(-240 - (i % 3) * 14, -14 + Math.floor(i / 3) * 28));
    const world = castWorld('necromancer', [...near, ...far]);
    world.player.skillMods = { attract: 'lure' };
    castOnce(world, build({ attract: 1 }), 'attract', 0.2);
    const [lure] = luresOf(world);
    expect(lure).toBeDefined();
    castOnce(world, build({ terror: 8 }), 'terror', 0.2);
    const fled = [...near, ...far].filter((e) => e.heading && Math.hypot(e.x - lure.x, e.y - lure.y) > 40);
    expect(fled.length).toBeGreaterThan(0);
    for (const e of fled) {
      const to = { x: lure.x - e.x, y: lure.y - e.y };
      const n = Math.hypot(to.x, to.y);
      expect((e.heading!.x * to.x + e.heading!.y * to.y) / n).toBeGreaterThan(0.9);
    }
  });
});
