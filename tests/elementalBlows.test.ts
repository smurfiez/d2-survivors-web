// HOR-4074: an attack skill that deals its blow as an element (Fire Arrow, Lightning Bolt, Power Strike, Berserk,
// Vengeance) lands a weapon blow, as D2 1.14d's do: its missile carries the weapon's damage (skills.txt SrcDam) and
// fires D2's domissiledamage event, so gear's Crushing Blow, Open Wounds, hit effects and procs on striking roll on it,
// and Life Stolen takes its share of the blow's physical part. What spreads from the blow is no blow. And a monster
// caged in Bone Prison shoots and casts nothing, as D2's bone walls catch its missiles.
import { beforeEach, describe, expect, test } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { attackPower, splitHit } from '../src/game/combat.ts';
import { useProcRoll, type ProcTrigger } from '../src/game/gearHooks.ts';
import { newPlayer } from '../src/game/player.ts';
import { blowEvents, strike, strikeStats } from '../src/game/strikes.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Element, Enemy, World } from '../src/game/types.ts';

/** What gear's proc roll was asked, trigger by trigger. */
let rolled: ProcTrigger[] = [];
beforeEach(() => {
  rolled = [];
  useProcRoll((_world, trigger) => void rolled.push(trigger));
});

/** A monster with `life` to spare that nothing about it softens or hardens. */
function monster(life: number): Enemy {
  return {
    ...{ dead: false, rank: 'normal', life, maxLife: life, resist: 1, mods: [], hitFlash: 0, chilledFor: 0, mode: 'walk', x: 0, y: 0, radius: 10 },
    type: { immune: [], size: 1, art: 'zombie', undead: false, demon: false, drain: 100 },
  } as unknown as Enemy;
}

/**
 * A level-10 Amazon's world dealing `element` as `source`, a weapon skill (its damage read through attackPower), its
 * hits `physical` of the bow's shot (splitHit) when given. A weapon skill by its own damage, whatever reads it here
 * (weaponBlows.ts, HOR-8116): `source` is a real one's.
 */
function world(element: Element, source: string, physical?: number): World {
  const player = newPlayer('amazon', {} as HeroView);
  player.level = 10;
  player.maxLife = 1000;
  player.life = 100;
  const w = { player, element, source, difficulty: 'normal', time: 0, timers: [], flashes: [], layer: { addChild: () => {} } } as unknown as World;
  attackPower(w, element);
  if (physical !== undefined) splitHit(w, source, { physical });
  return w;
}

describe("an elemental weapon skill's blow steals off its physical part", () => {
  test("Fire Arrow's arrow: 10% of its bow shot's quarter of 200, at half", () => {
    const w = world('fire', 'fireArrow', 0.25);
    strikeStats(w.player).lifeLeech = 0.1;
    strike(w, monster(10_000), 200, 0, true, true);
    expect(w.player.life).toBeCloseTo(102.5);
  });

  test('a blow of the element alone steals nothing, but rolls the procs on striking', () => {
    const w = world('lightning', 'lightningBolt');
    strikeStats(w.player).lifeLeech = 0.1;
    strike(w, monster(10_000), 200, 0, true, true);
    expect(w.player.life).toBe(100);
    expect(rolled).toEqual(['hit']);
  });

  test("the bow shot it takes off is what's left after the monster's physical resistance", () => {
    const w = world('fire', 'test.fireArrowResisted', 0.25);
    strikeStats(w.player).lifeLeech = 0.1;
    const e = monster(10_000);
    e.type.immune = ['physical'];
    strike(w, e, 200, 0, true, true);
    expect(w.player.life).toBe(100);
  });
});

describe("only the blow itself, of a weapon skill's (HOR-4074)", () => {
  test('a Crushing Blow lands on the blow, not on what spreads from it (a blast, a fork, a chain)', () => {
    const w = world('fire', 'explodingArrow');
    strikeStats(w.player).crushingBlow = 1;
    const struck = monster(10_000);
    strike(w, struck, 100, 0, true, true);
    // A quarter of its life, half that from a missile: 1250, and the 100.
    expect(struck.life).toBeCloseTo(10_000 - 100 - 1250);
    const blasted = monster(10_000);
    strike(w, blasted, 100);
    expect(blasted.life).toBe(10_000 - 100);
    expect(rolled).toEqual(['hit']);
  });

  test("a spell's fire is no blow, whatever is asked: its damage isn't the weapon's", () => {
    const player = newPlayer('sorceress', {} as HeroView);
    const w = { player, element: 'fire', source: 'test.fireBolt', difficulty: 'normal', time: 0, timers: [], flashes: [] } as unknown as World;
    strikeStats(player).crushingBlow = 1;
    const e = monster(10_000);
    strike(w, e, 100, 0, true, true);
    expect(e.life).toBe(10_000 - 100);
    expect(rolled).toEqual([]);
  });
});

describe('her elemental skills land weapon blows in play', () => {
  /** A level-1 Amazon with every blow a Crushing Blow and 50% Life Stolen, at 1 life of plenty. */
  function amazon(...enemies: Dummy[]) {
    // D2's Drain 100: what Life Stolen goes by (castWorld's dummy has none).
    for (const e of enemies) Object.assign(e.type, { drain: 100 });
    const w = castWorld('amazon', enemies);
    Object.assign(strikeStats(w.player), { crushingBlow: 1, lifeLeech: 0.5 });
    Object.assign(w.player, { life: 1, maxLife: 1e9 });
    return w;
  }
  const crushed = (e: Dummy) => e.hits.some((hit) => hit > 1e5);

  test('Fire Arrow crushes what it strikes and steals life off its bow shot', () => {
    const e = dummy(120, 0);
    const w = amazon(e);
    castOnce(w, build({ fireArrow: 1 }), 'fireArrow');
    expect(crushed(e)).toBe(true);
    expect(w.player.life).toBeGreaterThan(1);
  });

  test('Cold Arrow and Lightning Bolt crush what they strike', () => {
    for (const skill of ['coldArrow', 'lightningBolt'] as const) {
      const e = dummy(120, 0);
      castOnce(amazon(e), build({ [skill]: 1 }), skill);
      expect(crushed(e), skill).toBe(true);
    }
  });

  test("Power Strike's thrust crushes what it strikes", () => {
    const e = dummy(30, 0);
    castOnce(amazon(e), build({ powerStrike: 1 }), 'powerStrike');
    expect(crushed(e)).toBe(true);
  });

  test("Exploding Arrow's blast is no blow: only the monster its arrow strikes is crushed", () => {
    const mark = dummy(120, 0);
    const beside = dummy(130, 30);
    castOnce(amazon(mark, beside), build({ explodingArrow: 1 }), 'explodingArrow');
    expect(crushed(mark)).toBe(true);
    expect(beside.hits.length).toBeGreaterThan(0);
    expect(crushed(beside)).toBe(false);
  });
});

describe("the Barbarian's Berserk and the Paladin's Vengeance land weapon blows", () => {
  test("Berserk's magic blow crushes what it strikes", () => {
    const e = dummy(30, 0);
    const w = castWorld('barbarian', [e]);
    strikeStats(w.player).crushingBlow = 1;
    castOnce(w, build({ berserk: 1 }), 'berserk');
    expect(e.hits.some((hit) => hit > 1e5)).toBe(true);
  });

  test("Vengeance's blow crushes the monster struck, not those beside it, and rolls the procs on striking once", () => {
    const struck = dummy(30, 0);
    const beside = dummy(40, 20);
    const w = castWorld('paladin', [struck, beside]);
    strikeStats(w.player).crushingBlow = 1;
    castOnce(w, build({ vengeance: 1 }), 'vengeance');
    expect(struck.hits.some((hit) => hit > 1e5)).toBe(true);
    expect(beside.hits.length).toBeGreaterThan(0);
    expect(beside.hits.some((hit) => hit > 1e5)).toBe(false);
    expect(rolled.filter((t) => t === 'hit').length).toBe(1);
  });

  test('blowEvents on a monster already dead rolls the procs and nothing else', () => {
    const w = world('fire', 'test.vengeance');
    strikeStats(w.player).crushingBlow = 1;
    const e = monster(100);
    e.dead = true;
    blowEvents(w, e);
    expect(e.life).toBe(100);
    expect(rolled).toEqual(['hit']);
  });
});

describe("Bone Prison holds a caged monster's shots and spells (HOR-4074)", () => {
  test('it neither swings nor shoots nor casts while caged, and may once the bones crumble', () => {
    const e = dummy(120, 0);
    const w = castWorld('necromancer', [e]);
    castOnce(w, build({ bonePrison: 1 }), 'bonePrison', 0.1);
    for (let t = 0; t < 2; t += 0.1) {
      e.attackCooldown = 0;
      e.skillCooldown = 0;
      castFor(w, build({}), 0.1);
      expect(e.attackCooldown).toBeGreaterThan(0);
      expect(e.skillCooldown).toBeGreaterThan(0);
    }
    castFor(w, build({}), 1.5);
    e.skillCooldown = 0;
    castFor(w, build({}), 0.1);
    expect(e.skillCooldown).toBe(0);
  });

  test("a caged act boss can't walk or swing but still shoots and casts", () => {
    const boss = Object.assign(dummy(120, 0), { rank: 'actBoss' as const });
    const w = castWorld('necromancer', [boss]);
    castOnce(w, build({ bonePrison: 1 }), 'bonePrison', 0.1);
    boss.attackCooldown = 0;
    boss.skillCooldown = 0;
    castFor(w, build({}), 0.1);
    expect(boss.attackCooldown).toBeGreaterThan(0);
    expect(boss.skillCooldown).toBe(0);
  });
});
