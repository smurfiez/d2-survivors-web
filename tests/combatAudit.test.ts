// HOR-732's combat audit (docs/design/2026-10-18-combat-audit.md): the hero's damage, the hits she takes, her block and
// her speeds, each pinned to a hand-worked D2 1.14 example. A row the audit found WRONG is a `test.fails` until its fix
// lands, then a plain test; a row held for the combat batch names its ticket and stays `test.fails`.
//
// Sources: D2MOO's D2Game SUnitDmg.cpp (SUNITDMG_ApplyResistancesAndAbsorb, SUNITDMG_ExecuteEvents), SkillItem.cpp
// (SKILLITEM_EventFunc15_OpenWounds, SKILLITEM_EventFunc16_CrushingBlow) and D2Common Units.cpp (the anim rate of each
// mode: 120·x/(120+x) for IAS, FCR, FHR and FBR, 150·x/(150+x) for FRW), and D2 1.14d's difficultylevels.txt.
import { castShare, FCR_RATE_CAP, FCR_RATE_CEILING } from '../src/game/fcr.ts';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { LIFE_PER_HP } from '../src/game/bestiary.ts';
import { blockHit, damageShare, resisted, takeHit } from '../src/game/combat.ts';
import { runTimers } from '../src/game/effects.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { applyGear, gearTotals, type StatTotals } from '../src/game/items.ts';
import { statMods } from '../src/game/itemStats.ts';
import { LIFE_SCALE } from '../src/game/life.ts';
import { newPlayer } from '../src/game/player.ts';
import { strike, strikeStats } from '../src/game/strikes.ts';
import { attackTime, STARTING_WEAPONS } from '../src/game/attack.ts';
import type { Element, Enemy, World } from '../src/game/types.ts';
import { drawFrom } from './random.ts';

afterEach(() => vi.restoreAllMocks());

/** A monster with `life` to spare, of `rank`, with D2's `resists`. */
function monster(life: number, rank: Enemy['rank'] = 'normal', resists: Partial<Record<Element, number>> = {}, randomUnique = false): Enemy {
  return {
    ...{ dead: false, rank, life, maxLife: life, resist: 1, mods: [], hitFlash: 0, chilledFor: 0, mode: 'walk', x: 0, y: 0, radius: 10 },
    ...(randomUnique && { randomUnique }),
    type: { immune: [], resists, size: 1, art: 'zombie', undead: false, demon: false, drain: 100 },
  } as unknown as Enemy;
}

/** A world of one hero (a Barbarian unless said) at character level `level`, the blow's element `element`. */
function world(element: Element | null = 'physical', level = 10, cls: Parameters<typeof newPlayer>[0] = 'barbarian'): World {
  const player = newPlayer(cls, {} as HeroView);
  player.level = level;
  return {
    ...{ player, element, source: 'test', difficulty: 'normal', time: 0, timers: [], flashes: [], events: [] },
    layer: { addChild: () => {} },
  } as unknown as World;
}

/** Gear totals holding only `stats` (D2 item stats, as a unique rolls them). */
function totalsOf(stats: { stat: string; value: number }[]): StatTotals {
  const mods = statMods(stats);
  return gearTotals({ ring1: { id: 'r', base: 'Ring', type: 'ring', rarity: 'unique', name: 'Test', level: 1, mods } });
}

describe("the hero's resistances (SUNITDMG_ApplyResistancesAndAbsorb): MATCHES", () => {
  test('capped at 75, raised by +% Maximum Resist to 95 at most, floored at -100; the difficulty penalty before the cap', () => {
    const p = newPlayer('sorceress', {} as HeroView);
    p.resist = { fire: 90 };
    expect(resisted(p, 'fire')).toBeCloseTo(0.25, 10);
    p.maxResist = { fire: 30 };
    expect(resisted(p, 'fire')).toBeCloseTo(0.1, 10);
    // Hell's -100 on 90: -10, under no cap.
    expect(resisted(p, 'fire', -100)).toBeCloseTo(1.1, 10);
    p.resist = { fire: -250 };
    expect(resisted(p, 'fire')).toBeCloseTo(2, 10);
    // Magic takes no penalty (difficultylevels.txt's ResistPenalty is the four elements').
    p.resist = { magic: 20 };
    expect(resisted(p, 'magic', -100)).toBeCloseTo(0.8, 10);
  });
});

describe('Magic Damage Reduced (sgDamageStatTable: DAMAGE_REDUCTION_MAGICAL on fire, lightning, cold and magic)', () => {
  /** What a hit of `amount` of `element` takes off a hero with `mdr` Magic Damage Reduced and `res` of that resistance. */
  function taken(element: Element, amount: number, mdr: number, res: number) {
    const w = world(null, 30, 'sorceress');
    const p = w.player;
    p.maxLife = p.life = 100_000;
    p.magicReduced = mdr;
    p.resist = { [element]: res };
    takeHit(w, amount, false, element);
    return 100_000 - p.life;
  }

  test('D2 takes its points off before the resistance: a 100-point magic hit, MDR 10, 50% magic resist leaves 45', () => {
    // D2: (100 - 10) × 50% = 45, in D2's points; LIFE_SCALE times both here.
    expect(taken('magic', 100 * LIFE_SCALE, 10, 50)).toBeCloseTo(45 * LIFE_SCALE, 6);
  });

  test('and off fire, lightning and cold hits too, never poison', () => {
    expect(taken('fire', 100 * LIFE_SCALE, 10, 50)).toBeCloseTo(45 * LIFE_SCALE, 6);
    expect(taken('cold', 100 * LIFE_SCALE, 10, 0)).toBeCloseTo(90 * LIFE_SCALE, 6);
    expect(taken('lightning', 100 * LIFE_SCALE, 10, 0)).toBeCloseTo(90 * LIFE_SCALE, 6);
    expect(taken('poison', 100 * LIFE_SCALE, 10, 0)).toBeCloseTo(100 * LIFE_SCALE, 6);
  });
});

describe('Absorb (after resistance, the percent first at 40% at most, then the flat points): MATCHES', () => {
  test('a 100-point fire hit, 50% resist, 50% absorb (held to 40) and 10 flat: 20 absorbed of 50, then 10 more', () => {
    const w = world(null, 30, 'sorceress');
    const p = w.player;
    p.maxLife = 100_000;
    p.life = 50_000;
    p.resist = { fire: 50 };
    p.absorb = { fire: { flat: 10, percent: 50, perLevel: 0 } };
    takeHit(w, 100 * LIFE_SCALE, false, 'fire');
    // Dealt 50 (× LIFE_SCALE); absorbed 40% of it (20) and 10 points of the rest, all turned to life: 50 - 30 - 30.
    expect(p.life).toBeCloseTo(50_000 - 50 * LIFE_SCALE + 2 * 30 * LIFE_SCALE, 6);
  });
});

describe("a monster's resistances and their breaking (HOR-449): MATCHES", () => {
  test('(100 - res)% of a hit, none at 100 or more, twice it at -100', () => {
    const w = world('fire');
    expect(damageShare(w, monster(10, 'normal', { fire: 40 }), 'fire')).toBeCloseTo(0.6, 10);
    expect(damageShare(w, monster(10, 'normal', { fire: 110 }), 'fire')).toBe(0);
    expect(damageShare(w, monster(10, 'normal', { fire: -150 }), 'fire')).toBeCloseTo(2, 10);
  });
});

describe("gear's -% to Enemy Resistance (passive_*_pierce): D2 lowers the monster's resistance; an immune's by a fifth here (HOR-2408)", () => {
  /** What a hit of `element` does at 1 to a monster of `res`, through a hero wearing `pierce` of it. */
  function dealt(element: 'fire' | 'cold' | 'lightning' | 'poison', res: number, pierce: number) {
    const stat = { fire: 'passive_fire_pierce', cold: 'passive_cold_pierce', lightning: 'passive_ltng_pierce', poison: 'passive_pois_pierce' }[element];
    const w = world(element, 30, 'sorceress');
    applyGear(w.player, totalsOf([{ stat, value: pierce }]), 1);
    return w.player.mastery[element] * damageShare(w, monster(10, 'normal', { [element]: res }), element);
  }

  test("Griffon's Eye's -20% lightning on a 50%-resistant monster: it takes 70%, not 50% × 1.2", () => {
    expect(dealt('lightning', 50, 20)).toBeCloseTo(0.7, 10);
  });

  test("on a monster of no resistance, 120%; a 110% immune stays immune at a fifth of it (106), a 100% one doesn't (96)", () => {
    expect(dealt('fire', 0, 20)).toBeCloseTo(1.2, 10);
    expect(dealt('cold', 110, 20)).toBe(0);
    expect(dealt('cold', 100, 20)).toBeCloseTo(0.04, 10);
  });
});

describe('Critical Strike and Deadly Strike (D2 rolls each in turn: 1 - (1 - CS)(1 - DS) of hits double)', () => {
  /** The damage one blow of 100 deals with the dice at `roll`, through a hero of `crit` and gear's `deadly` Deadly Strike. */
  function blow(crit: number, deadly: number, roll: number) {
    const w = world();
    strikeStats(w.player).crit = crit;
    applyGear(w.player, totalsOf([{ stat: 'item_deadlystrike', value: deadly }]), 1);
    drawFrom(() => roll);
    const e = monster(1e9);
    strike(w, e, 100);
    return 1e9 - e.life;
  }

  test('30% Critical Strike and 33% Deadly Strike: 53.1% of blows double, not 63%', () => {
    expect(blow(0.3, 33, 0.52)).toBe(200);
    expect(blow(0.3, 33, 0.6)).toBe(100);
  });

  test('either alone at its own chance', () => {
    expect(blow(0, 33, 0.32)).toBe(200);
    expect(blow(0, 33, 0.34)).toBe(100);
    expect(blow(0.3, 0, 0.29)).toBe(200);
  });
});

describe('Crushing Blow (SKILLITEM_EventFunc16_CrushingBlow)', () => {
  /** What one crushing blow of no damage takes off a monster of `rank` at 4000 of 8000 life. */
  function crushed(rank: Enemy['rank'], randomUnique = false, missile = false) {
    const w = world();
    strikeStats(w.player).crushingBlow = 1;
    const e = monster(8000, rank, {}, randomUnique);
    e.life = 4000;
    strike(w, e, 0, 0, missile);
    return 4000 - e.life;
  }

  test("a quarter of current life, an eighth of an act boss's or a super unique's, halved again from a missile: MATCHES", () => {
    expect(crushed('normal')).toBe(1000);
    expect(crushed('champion')).toBe(1000);
    expect(crushed('boss')).toBe(500);
    expect(crushed('actBoss')).toBe(500);
    expect(crushed('normal', false, true)).toBe(500);
  });

  test("a random unique is no boss to it (MONSTERS_IsBoss, MONTYPEFLAG_SUPERUNIQUE): a quarter", () => {
    expect(crushed('boss', true)).toBe(1000);
  });

  /** The same blow on a monster that spawned with `toughness` (its /players life bonus), `terror` a tier's world. */
  function crushedAt(toughness: number, rank: Enemy['rank'] = 'normal', terror = false) {
    const w = world();
    if (terror) (w as { terror?: unknown }).terror = { tier: 170 };
    strikeStats(w.player).crushingBlow = 1;
    const e = Object.assign(monster(36_000, rank), { toughness });
    e.life = 18_000;
    strike(w, e, 0);
    return 18_000 - e.life;
  }

  test("its divisor grows with /players' life bonus (HOR-1006): 1/18 at /players 8, the same share of the monster's own life: MATCHES", () => {
    expect(crushedAt(1)).toBe(4500);
    expect(crushedAt(4.5)).toBe(1000);
    // A super unique's eighth, at /players 4 (life ×2.5): 1/20.
    expect(crushedAt(2.5, 'boss')).toBe(900);
  });

  test("a Terror tier's /players past 8 too (HOR-3360): at tier 170 (/players 177, life ×89) a blow takes 1/356", () => {
    expect(crushedAt(89, 'normal', true)).toBeCloseTo(18_000 / 356, 6);
    // A tier's act boss takes /players (HOR-1119); off a tier his toughness is his own toughening, and he keeps his eighth.
    expect(crushedAt(89, 'actBoss', true)).toBeCloseTo(18_000 / 712, 6);
    expect(crushedAt(3, 'actBoss')).toBe(2250);
  });

  test("taken through its physical resistance (nDamageResist): a 50% physical-resistant monster loses an eighth: MATCHES", () => {
    const w = world();
    strikeStats(w.player).crushingBlow = 1;
    const e = monster(8000, 'normal', { physical: 50 });
    e.life = 4000;
    strike(w, e, 0);
    expect(4000 - e.life).toBe(500);
  });
});

describe('Open Wounds (SKILLITEM_EventFunc15_OpenWounds: 200 frames of HP regen lowered by the attacker-level formula + 40)', () => {
  /** The bleed a monster of `rank` takes in all from one blow by a hero of level `level`. */
  function bled(rank: Enemy['rank'], level: number, randomUnique = false) {
    const w = world('physical', level);
    strikeStats(w.player).openWounds = 1;
    const e = monster(1e9, rank, {}, randomUnique);
    strike(w, e, 0);
    for (let t = 0; t <= 200; t++) {
      w.time = t / 10;
      runTimers(w);
    }
    return 1e9 - e.life;
  }
  /** D2's 256ths of a point a frame at character level `l` (nValues 9, 18, 27, 36, 45). */
  const d2PerFrame = (l: number) => {
    const v = [9, 18, 27, 36, 45];
    if (l <= 1) return 40;
    if (l > 60) return v[4] * (l - 60) + 15 * (v[1] + v[2] + v[3]) + 14 * v[0] + 40;
    if (l > 45) return v[3] * (l - 45) + 15 * (v[1] + v[2]) + 14 * v[0] + 40;
    if (l > 30) return 15 * v[1] + v[2] * (l - 30) + 14 * v[0] + 40;
    if (l > 15) return v[1] * (l - 15) + 14 * v[0] + 40;
    return v[0] * (l - 1) + 40;
  };
  /** Its 8 seconds' worth in this game's monster life. */
  const eightSeconds = (l: number) => (d2PerFrame(l) * 200 * LIFE_PER_HP) / 256;

  test('levels 10, 20, 40 and 50: MATCHES', () => {
    for (const l of [10, 20, 40, 50]) expect(bled('normal', l)).toBeCloseTo(eightSeconds(l), 0);
  });

  test('past level 60, 45 a level more (a level-70 hero bleeds 1831 a frame, not 1741)', () => {
    expect(bled('normal', 70)).toBeCloseTo(eightSeconds(70), 0);
  });

  test('halved on a champion or a unique (type flags 0xC), in full on an act boss', () => {
    expect(bled('champion', 20)).toBeCloseTo(eightSeconds(20) / 2, 0);
    expect(bled('boss', 20, true)).toBeCloseTo(eightSeconds(20) / 2, 0);
    expect(bled('actBoss', 20)).toBeCloseTo(eightSeconds(20), 0);
  });
});

describe('Faster Block Rate (UNITS_UpdateBlockAnimRateAndVelocity: (50 + 120·FBR/(120+FBR))% of the anim rate)', () => {
  /** The frames, at D2's 25 a second, a block takes with `fbr`, `frames` a direction in its BL, `holy` under Holy Shield. */
  function blockFrames(fbr: number, frames = 5, holy = false) {
    const w = world(null, 1, 'sorceress');
    const p = w.player;
    Object.assign(p, { block: 75, dexterity: 1000, stillFor: 1, fasterBlock: fbr, blockFrames: frames, skillBlock: holy ? 1 : 0 });
    drawFrom(() => 0);
    expect(blockHit(w)).toBe(true);
    return Math.round(p.action!.duration * 25 * 1000) / 1000;
  }
  /** D2's: ceil(256·N / floor(256·rate/100)) − 1 frames. */
  const d2 = (fbr: number, frames: number, base = 50) => {
    const efbr = fbr > 0 ? Math.floor((120 * fbr) / (120 + fbr)) : 0;
    return Math.ceil((256 * frames) / Math.floor((256 * (base + efbr)) / 100)) - 1;
  };

  test('at 0% the Sorceress blocks in 9 frames (Arreat Summit): MATCHES', () => {
    expect(blockFrames(0)).toBe(9);
  });

  test("the Sorceress's breakpoints, 15% to 7 frames, 48% to 5, 200% to 3 (Arreat Summit's table)", () => {
    expect([d2(15, 5), d2(48, 5), d2(200, 5)]).toEqual([7, 5, 3]);
    expect(blockFrames(15)).toBeCloseTo(7, 0);
    expect(blockFrames(48)).toBeCloseTo(5, 0);
    expect(blockFrames(200)).toBeCloseTo(3, 0);
  });

  test('Holy Shield doubles the base rate (nBlockRateBonus 100)', () => {
    expect(blockFrames(0, 5, true)).toBeCloseTo(d2(0, 5, 100), 0);
  });
});

describe("Life Stolen by difficulty (difficultylevels.txt LifeStealDivisor 1, 2, 3; monstats Drain): MATCHES", () => {
  test('a Hell zombie (Drain 50) gives up a sixth of 10% leech', () => {
    const w = world();
    (w as { difficulty: string }).difficulty = 'hell';
    strikeStats(w.player).lifeLeech = 0.1;
    w.player.maxLife = 100_000;
    w.player.life = 1000;
    const e = monster(1e9);
    (e.type as { drain: number }).drain = 50;
    strike(w, e, 1200);
    // 1200 × 10% × 50% / 3, at LIFE_SCALE / LIFE_PER_HP.
    expect(w.player.life).toBeCloseTo(1000 + ((1200 * 0.1 * 0.5) / 3) * (LIFE_SCALE / LIFE_PER_HP), 6);
  });

  /** The life 10% leech gives on one blow of `amount` at a monster of `resists`, with Crushing Blow's chance `crush`. */
  function leeched(amount: number, resists: Partial<Record<Element, number>>, crush = 0, roll = 0.99) {
    const w = world();
    strikeStats(w.player).lifeLeech = 0.1;
    strikeStats(w.player).crushingBlow = crush;
    w.player.maxLife = 100_000;
    w.player.life = 1000;
    drawFrom(() => roll);
    const e = monster(1e9, 'normal', resists);
    strike(w, e, amount);
    return (w.player.life - 1000) / (LIFE_SCALE / LIFE_PER_HP);
  }

  test("off the physical damage after the monster's resistance (dwPhysDamage): half from a 50% physical-resistant one, none from an immune", () => {
    expect(leeched(1000, { physical: 50 })).toBeCloseTo(50, 6);
    expect(leeched(1000, { physical: 100 })).toBe(0);
  });

  test("never off Crushing Blow's chunk, D2's own event (SKILLITEM_EventFunc16_CrushingBlow), which no leech reads", () => {
    expect(leeched(1000, {}, 1, 0)).toBeCloseTo(100, 6);
  });
});

describe('weapon speed (weapons.txt speed, the WSM) on the attack: MATCHES, without the frame breakpoints', () => {
  test("a Druid's Club (-10) swings its 19 frames 10% quicker; a Short Bow (5) 5% slower", () => {
    expect(attackTime('druid')).toBeCloseTo(19 / (25 * 1.1), 10);
    expect(attackTime('amazon')).toBeCloseTo(14 / (25 * 0.95), 10);
    expect(STARTING_WEAPONS.barbarian.speed).toBe(0);
  });
});

describe("Faster Cast Rate (HOR-1272: D2's curve raised to 100 + 160·FCR/(120+FCR), at most 200, where D2's is 120 and 175)", () => {
  /** A cooldown's share left after gear's `fcr`. */
  function cooldown(fcr: number) {
    const p = newPlayer('sorceress', {} as HeroView);
    applyGear(p, totalsOf([{ stat: 'item_fastercastrate', value: fcr }]), 1);
    return p.castSpeed;
  }
  /** D2's own share at `fcr` (UNITS_UpdateCastAnimRateAndVelocity), which HOR-746 had: 100 + 120·FCR/(120+FCR), at most 175. */
  const d2 = (fcr: number) => 100 / Math.min(175, 100 + (120 * fcr) / (120 + fcr));

  // HOR-1272 reverses HOR-746's D2 cap at the user's request: twice as often at D2's own 200%, diminishing returns kept.
  test('HOR-1272: 0% is her base, 100% is 0.58 of the time, 200% is half, and 400% counts at half past it (HOR-4166)', () => {
    expect(cooldown(0)).toBe(1);
    expect(cooldown(100)).toBeCloseTo(100 / (100 + (160 * 100) / 220), 10);
    expect(cooldown(100)).toBeCloseTo(0.579, 3);
    expect(cooldown(200)).toBeCloseTo(0.5, 10);
    // The pool's rate goes on past 200 (223 at 400%), and what a recharge reads has it at half: 212.
    expect(cooldown(400)).toBeCloseTo(100 / (100 + (160 * 400) / 520), 10);
    expect(castShare({ castSpeed: cooldown(400), cls: 'sorceress' })).toBeCloseTo(100 / (200 + (100 / cooldown(400) - 200) / 2), 10);
  });

  test("HOR-1272: every point casts at least as fast as D2's, and past D2's 175 from 200% on", () => {
    for (const fcr of [0, 10, 20, 50, 100, 150, 200, 400]) expect(cooldown(fcr)).toBeLessThanOrEqual(d2(fcr) + 1e-12);
    // Before it: D2's 0.85 at 20% is 0.81, its 0.64 at 105% is 0.57, its 0.57 at 200% is 0.5.
    expect(cooldown(20)).toBeCloseTo(0.814, 3);
    expect(cooldown(200) / d2(200)).toBeCloseTo(175 / 200, 10);
  });

  test("the returns still diminish: each 50% adds less than the 50% before it", () => {
    const steps = [0, 50, 100, 150, 200].map(cooldown).map((s) => 1 / s);
    for (let i = 2; i < steps.length; i++) expect(steps[i] - steps[i - 1]).toBeLessThan(steps[i - 1] - steps[i - 2]);
  });

  test("past the cap a caster's every haste counts at half, and no stack passes the ceiling (HOR-4166)", () => {
    const p = newPlayer('assassin', {} as HeroView);
    applyGear(p, totalsOf([{ stat: 'item_fastercastrate', value: 200 }]), 1);
    // Burst of Speed's or Warmth's own haste, multiplied on (classes/*.ts): the stored speed goes under the cap...
    p.castSpeed *= 0.7;
    expect(p.castSpeed).toBeLessThan(0.5);
    // ...and what every recharge and swing reads (castShare) has the rate past it at half: 286 is 243.
    expect(castShare(p)).toBeCloseTo(100 / (FCR_RATE_CAP + (100 / 0.35 - FCR_RATE_CAP) / 2), 10);
    // A haste of 3 on top of that: the ceiling, 2.5 times as often.
    p.castSpeed /= 3;
    expect(castShare(p)).toBeCloseTo(100 / FCR_RATE_CEILING, 10);
    // A class's haste alone up to the cap: 1.75 times as often (D2's cap, once castShare's) is no longer held back.
    expect(castShare({ castSpeed: 1 / 1.75, cls: 'sorceress' })).toBeCloseTo(1 / 1.75, 10);
    const slow = newPlayer('paladin', {} as HeroView);
    expect(castShare(slow)).toBe(1);
  });

  test("a Paladin's, a Barbarian's or an Amazon's cap stays hard (fcr.ts SOFT_CAP, the owner, 28 Oct)", () => {
    for (const cls of ['paladin', 'barbarian', 'amazon'] as const) {
      const p = newPlayer(cls, {} as HeroView);
      applyGear(p, totalsOf([{ stat: 'item_fastercastrate', value: 200 }]), 1);
      // Fanaticism's haste, or any: past the cap nothing.
      p.castSpeed *= 0.7;
      expect(castShare(p)).toBeCloseTo(100 / FCR_RATE_CAP, 10);
    }
  });

  test('every source adds to one total before the curve: two 100% items are 200%, not two 0.58s', () => {
    const p = newPlayer('sorceress', {} as HeroView);
    applyGear(p, totalsOf([{ stat: 'item_fastercastrate', value: 100 }]), 1);
    applyGear(p, totalsOf([{ stat: 'item_fastercastrate', value: 100 }]), 1);
    expect(p.castSpeed).toBeCloseTo(0.5, 10);
    // And off again, back to her base.
    applyGear(p, totalsOf([{ stat: 'item_fastercastrate', value: 100 }]), -1);
    applyGear(p, totalsOf([{ stat: 'item_fastercastrate', value: 100 }]), -1);
    expect(p.castSpeed).toBeCloseTo(1, 10);
  });
});
