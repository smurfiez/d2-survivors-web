// The 2026-10-19 stats audit's checks (docs/audits/2026-10-19-stats.md): the hero's speeds and breakpoints, caps,
// diminishing returns and stacking against D2 1.14. A plain test pins what the game does today, where it is D2's; a
// `test.fails` holds D2's expectation until its Linear issue's fix lands, then turns into a plain test.
//
// Sources, read outside the repo:
// - D2MOO (ThePhrozenKeep/D2MOO, master): D2Common Units.cpp (each mode's animation rate), D2Skills.cpp
//   (SKILLS_GetBonusSkillLevel), D2Game SUnitDmg.cpp (sgDamageStatTable, SUNITDMG_ApplyResistancesAndAbsorb,
//   SUNITDMG_ApplyColdState), Items.cpp (the quality roll).
// - D2 1.14d's tables (blizzhackers/d2data, branch 1.14d): skills, states, difficultylevels, shrines.
// - The Amazon Basin's and the Arreat Summit's breakpoint tables, which D2's frame formula below reproduces from the
//   animations' frames and speeds as public/d2/classes.json has them (COF framesPerDirection, animdata speed).
import { Texture } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { blockHit, damageEnemy, heroResistance, physicalTaken, resistance } from '../src/game/combat.ts';
import { castShare, fcrSpeed, FCR_RATE_CAP, FCR_RATE_CEILING } from '../src/game/fcr.ts';
import { addFrw, addVelocity, effectiveFrw, speedPercent } from '../src/game/frw.ts';
import { describeStats, statMods, useItemStats, type ItemStat, type ItemStatData } from '../src/game/itemStats.ts';
import { applyGear, diminishedMagicFind, gearTotals, heldBonus, itemRatioOf, MF_FACTOR, qualityChance, rollBase, type Item, type Mod } from '../src/game/items.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { afflict, afflictionTint, chillSlow, freezePlayer, newPlayerAfflictions, updatePlayerAfflictions } from '../src/game/playerAfflictions.ts';
import { updateEnemies } from '../src/game/enemies.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import { Shrines, type ShrineTypes } from '../src/game/shrines.ts';
import { critChance as critChanceOf, strike, strikeStats } from '../src/game/strikes.ts';
import { isFrozen } from '../src/game/afflictions.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Player, World } from '../src/game/types.ts';
import { passiveBonus } from '../src/game/upgrades.ts';
import { build, castWorld, dummy } from './castWorld.ts';
import { ITEM_STATS } from './fixtures.ts';
import { STARTING_WEAPONS } from '../src/game/attack.ts';
import { drawFrom } from './random.ts';
import { drawWith } from '../src/game/simRandom.ts';

afterEach(() => vi.restoreAllMocks());

const hero = (cls: ClassName) => newPlayer(cls, {} as HeroView);
const ring = (mods: Mod[]): Item => ({ id: 'r', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Test', level: 1, mods });
const wear = (p: Player, mods: Mod[]) => applyGear(p, gearTotals({ ring1: ring(mods) }), 1);

// ——— D2's frame formula (D2MOO Units.cpp) ———

/** D2's diminishing for Faster Cast, Hit Recovery and Block Rate and Increased Attack Speed: 120·x/(120+x), whole. */
const eased = (x: number) => (x ? Math.floor((120 * x) / (120 + x)) : 0);
/**
 * The frames a mode of `n` frames at animdata speed `speed` (256 is 25 a second) takes at `x` of its stat: the mode
 * plays at `base` + eased(x) percent of its speed (cast 100, capped at 175; get-hit and block 50; block under Holy
 * Shield 100), ⌈256·n / ⌊speed·rate/100⌋⌉ − 1. A sequence (the Sorceress's Lightning and Chain Lightning) has no − 1.
 */
function d2Frames(n: number, speed: number, base: number, x: number, o: { cap?: number; sequence?: boolean } = {}) {
  const rate = Math.min(o.cap ?? Infinity, base + eased(x));
  return Math.ceil((256 * n) / Math.floor((speed * rate) / 100)) - (o.sequence ? 0 : 1);
}
/** The breakpoints, "stat:frames", from 0 to `to`. */
function breakpoints(n: number, speed: number, base: number, o: { cap?: number; sequence?: boolean; to?: number } = {}) {
  const out: string[] = [];
  let last = -1;
  for (let x = 0; x <= (o.to ?? 200); x++) {
    const f = d2Frames(n, speed, base, x, o);
    if (f !== last) out.push(`${x}:${(last = f)}`);
  }
  return out.join(' ');
}

/**
 * Each form's cast (SC), get-hit (GH) and block (BL): framesPerDirection and speed (fps × 256 / 25) from
 * public/d2/classes.json. The Druid's SC plays at 208, his GH at 248; the Werebear's SC at 152, GH 184, BL 200; the
 * Werewolf's SC at 168. The Amazon's BL is her one-handed thrust's (1HT-BL), the one the extraction has.
 */
const FORMS = {
  amazon: { sc: [20, 256], gh: [6, 256], bl: [3, 256] },
  assassin: { sc: [17, 256], gh: [5, 256], bl: [3, 256] },
  barbarian: { sc: [14, 256], gh: [5, 256], bl: [4, 256] },
  druid: { sc: [15, 208], gh: [7, 248], bl: [6, 256] },
  necromancer: { sc: [16, 256], gh: [7, 256], bl: [6, 256] },
  paladin: { sc: [16, 256], gh: [5, 256], bl: [3, 256] },
  sorceress: { sc: [14, 256], gh: [8, 256], bl: [5, 256] },
  werewolf: { sc: [11, 168], gh: [4, 256], bl: [5, 256] },
  werebear: { sc: [10, 152], gh: [5, 184], bl: [5, 200] },
} as const;

describe('Faster Cast Rate, per class (fcr.ts)', () => {
  /** D2's cast rate cap, 175 (Units.cpp), which its published breakpoints stop at; the game's is FCR_RATE_CAP (HOR-1272). */
  const D2_CAP = 175;
  // The Amazon Basin's FCR tables, every class, the wereforms and the Sorceress's Lightning and Chain Lightning.
  const PUBLISHED: Record<string, string> = {
    amazon: '0:19 7:18 14:17 22:16 32:15 48:14 68:13 99:12 152:11',
    assassin: '0:16 8:15 16:14 27:13 42:12 65:11 102:10 174:9',
    barbarian: '0:13 9:12 20:11 37:10 63:9 105:8 200:7',
    druid: '0:18 4:17 10:16 19:15 30:14 46:13 68:12 99:11 163:10',
    necromancer: '0:15 9:14 18:13 30:12 48:11 75:10 125:9',
    paladin: '0:15 9:14 18:13 30:12 48:11 75:10 125:9',
    sorceress: '0:13 9:12 20:11 37:10 63:9 105:8 200:7',
    werewolf: '0:16 6:15 14:14 26:13 40:12 60:11 95:10 157:9',
    werebear: '0:16 7:15 15:14 26:13 40:12 63:11 99:10 163:9',
  };

  test("D2's formula, on the extraction's frames, gives the published table of every class and wereform", () => {
    for (const [form, { sc }] of Object.entries(FORMS)) expect(breakpoints(sc[0], sc[1], 100, { cap: D2_CAP }), form).toBe(PUBLISHED[form]);
    // Lightning and Chain Lightning: a 19-frame sequence.
    expect(breakpoints(19, 256, 100, { cap: D2_CAP, sequence: true })).toBe('0:19 7:18 15:17 23:16 35:15 52:14 78:13 117:12 194:11');
  });

  // HOR-1272 left D2's frames at the user's request: the curve reaches twice as often at 200%, where D2's stops at 1.75.
  test("the game's one smooth curve casts at least as fast as every class's D2 frames from 0 to 200, and counts at half past twice as often", () => {
    for (const [form, { sc }] of Object.entries(FORMS)) {
      const base = d2Frames(sc[0], sc[1], 100, 0);
      for (let fcr = 0; fcr <= 200; fcr++) {
        const d2 = d2Frames(sc[0], sc[1], 100, fcr, { cap: D2_CAP }) / base;
        // D2's frames fall on breakpoints, the curve between them: at most 8% slower at one, and never past twice as fast.
        expect(fcrSpeed(fcr) / d2, `${form} at ${fcr}%`).toBeLessThan(1.08);
        expect(fcrSpeed(fcr), `${form} at ${fcr}%`).toBeGreaterThanOrEqual(100 / FCR_RATE_CAP);
      }
    }
    // Past 200 the curve goes on, toward 260 (HOR-4166; it stopped at 200 until then), where D2's rate stops at 175
    // (Units.cpp).
    expect(FCR_RATE_CAP).toBe(200);
    expect(fcrSpeed(200)).toBeCloseTo(0.5, 10);
    expect(fcrSpeed(10_000)).toBeCloseTo(100 / (100 + (160 * 10_000) / 10_120), 10);
    // And a caster's every haste together (the classes' own too) counts at half past it, up to 2.5 times as often
    // (castShare); a Paladin's, a Barbarian's or an Amazon's stops at it (SOFT_CAP).
    expect(castShare({ castSpeed: 100 / 240, cls: 'sorceress' })).toBeCloseTo(100 / 220, 10);
    expect(castShare({ castSpeed: 0.2, cls: 'sorceress' })).toBeCloseTo(100 / FCR_RATE_CEILING, 10);
    expect(castShare({ castSpeed: 100 / 240, cls: 'paladin' })).toBeCloseTo(100 / FCR_RATE_CAP, 10);
  });
});

describe('Faster Hit Recovery and Faster Block Rate, per class (combat.ts)', () => {
  const FHR: Record<string, string> = {
    amazon: '0:11 6:10 13:9 20:8 32:7 52:6 86:5 174:4',
    assassin: '0:9 7:8 15:7 27:6 48:5 86:4 200:3',
    barbarian: '0:9 7:8 15:7 27:6 48:5 86:4 200:3',
    druid: '0:14 3:13 7:12 13:11 19:10 29:9 42:8 63:7 99:6 174:5',
    necromancer: '0:13 5:12 10:11 16:10 26:9 39:8 56:7 86:6 152:5',
    paladin: '0:9 7:8 15:7 27:6 48:5 86:4 200:3',
    sorceress: '0:15 5:14 9:13 14:12 20:11 30:10 42:9 60:8 86:7 142:6',
    werewolf: '0:7 9:6 20:5 42:4 86:3',
    werebear: '0:13 5:12 10:11 16:10 24:9 37:8 54:7 86:6 152:5',
  };
  const FBR: Record<string, string> = {
    amazon: '0:5 13:4 32:3 86:2',
    assassin: '0:5 13:4 32:3 86:2',
    barbarian: '0:7 9:6 20:5 42:4 86:3',
    druid: '0:11 6:10 13:9 20:8 32:7 52:6 86:5 174:4',
    necromancer: '0:11 6:10 13:9 20:8 32:7 52:6 86:5 174:4',
    paladin: '0:5 13:4 32:3 86:2',
    sorceress: '0:9 7:8 15:7 27:6 48:5 86:4 200:3',
    werewolf: '0:9 7:8 15:7 27:6 48:5 86:4 200:3',
    werebear: '0:12 5:11 10:10 16:9 27:8 40:7 65:6 109:5',
  };

  test("D2's formula gives the published FHR and FBR tables; the game's flinch is D2's at 0% FHR (2·frames − 1), which FHR doesn't touch", () => {
    for (const [form, { gh, bl }] of Object.entries(FORMS)) {
      expect(breakpoints(gh[0], gh[1], 50), form).toBe(FHR[form]);
      expect(breakpoints(bl[0], bl[1], 50), form).toBe(FBR[form]);
    }
    // Holy Shield: the block at 100% + FBR.
    expect(breakpoints(3, 256, 100)).toBe('0:2 86:1');
  });

  /** The block's length in frames for a hero whose BL has `frames`, at `fbr` (Math.random 0: it blocks). */
  function blockFrames(frames: number, fbr: number, holyShield = false) {
    drawFrom(() => 0);
    const player = { ...hero('paladin'), block: 75, dexterity: 1000, level: 1, stillFor: 1, fasterBlock: fbr, blockFrames: frames, skillBlock: holyShield ? 1 : 0 };
    const world = { player, time: 0 } as unknown as World;
    expect(blockHit(world)).toBe(true);
    return Math.round(player.action!.duration * 25);
  }

  test("the game's block plays D2's frames for every class's BL at 256 (D2MOO UNITS_UpdateBlockAnimRateAndVelocity)", () => {
    for (const [form, { bl }] of Object.entries(FORMS)) {
      if (bl[1] !== 256) continue;
      for (const fbr of [0, 7, 13, 20, 32, 48, 86, 174]) expect(blockFrames(bl[0], fbr), `${form} at ${fbr}%`).toBe(d2Frames(bl[0], 256, 50, fbr));
    }
    expect(blockFrames(3, 0, true)).toBe(2);
    expect(blockFrames(3, 86, true)).toBe(1);
  });
});

describe("Increased Attack Speed and weapon speed (WSM): HOR-1066", () => {
  test("gear's IAS is half as much FCR, through FCR's curve: 40% recharges as 20% FCR does (documented, items.ts)", () => {
    const p = hero('barbarian');
    wear(p, [{ stat: 'attackSpeed', value: 40 }]);
    expect(castShare(p)).toBeCloseTo(fcrSpeed(20), 10);
  });

  // weapons.txt speed: Phase Blade -30, Great Maul 20 (items.ts BASES keeps both, as `speed`). D2's EIAS takes the
  // WSM off: at 0 IAS a Phase Blade swings at 130% and a Great Maul at 80% (Units.cpp UNITS_UpdateAttackAnimRateAndVelocity).
  test.fails("a Phase Blade's skills recharge faster than a Great Maul's, as D2's weapon speed has them", () => {
    const share = (base: string) => {
      const p = hero('barbarian');
      applyGear(p, gearTotals({ weapon: rollBase(base, 'normal', 1, 30) }), 1);
      return castShare(p);
    };
    expect(share('Phase Blade')).toBeLessThan(share('Great Maul'));
  });
});

describe('Faster Run/Walk and slows (frw.ts, playerAfflictions.ts): HOR-1060', () => {
  test("FRW is D2's 150·x/(150+x), added to the skills' velocity as one sum (Units.cpp UNITS_UpdateRunWalkAnimRateAndVelocity)", () => {
    expect(effectiveFrw(40)).toBe(31);
    const p = hero('barbarian');
    const base = p.speed;
    addFrw(p, 40);
    addVelocity(p, 40);
    expect(speedPercent(p)).toBe(171);
    expect(p.speed).toBeCloseTo(base * 1.71, 10);
  });

  // D2MOO SUNITDMG_ApplyColdState: a chilled player takes SUNITDMG_GetColdEffect's -50 to STAT_VELOCITYPERCENT, the
  // pool FRW adds to; skills.txt Holy Freeze's aurastat1 is -dm34 velocitypercent too, its own state (holywindcold),
  // so the two add; UNITS_UpdateRunWalkAnimRateAndVelocity floors the sum at 25%.
  const slowed = () => {
    const p = hero('barbarian');
    const base = p.speed;
    addFrw(p, 40);
    addVelocity(p, 40);
    const world = { player: p, afflictions: newPlayerAfflictions(), difficulty: 'hell' } as unknown as World;
    return { p, base, world };
  };

  test("a chill takes 50 points off her speed's sum: 171% − 50 = 121%, 181.5", () => {
    const { p, base, world } = slowed();
    afflict(world, { type: 'cold', damage: 0, duration: 4 } as never);
    expect(p.speed * chillSlow(world)).toBeCloseTo((base * 121) / 100, 2);
  });

  test('a chill and a Holy Freeze add, floored at 25% of her base speed', () => {
    const p = hero('sorceress');
    const world = { player: p, afflictions: newPlayerAfflictions(), difficulty: 'hell' } as unknown as World;
    afflict(world, { type: 'cold', damage: 0, duration: 4 } as never);
    world.afflictions.holyFreeze = 50;
    world.afflictions.holyFreezeLeft = 1;
    // 100 − 50 − 50 = 0, floored at 25 (before HOR-1060: the stronger alone, 0.5).
    expect(chillSlow(world)).toBeCloseTo(0.25, 10);
  });

  test("Decrepify's 50 and a 30% Holy Freeze add to a fast hero's 171%: 91%", () => {
    const { p, base, world } = slowed();
    world.afflictions.decrepify = 1;
    world.afflictions.holyFreeze = 30;
    world.afflictions.holyFreezeLeft = 1;
    expect(p.speed * chillSlow(world)).toBeCloseTo((base * 91) / 100, 2);
  });
});

describe('Resistances, Damage Reduced, block and critical strikes: caps as D2 has them', () => {
  test('resistance: 75% plus +Max, never past 95%, never under −100%, the difficulty penalty before the cap', () => {
    const p = hero('sorceress');
    p.resist = { fire: 200, cold: -300, lightning: 80 };
    p.maxResist = { fire: 40 };
    expect(heroResistance(p, 'fire')).toBe(95);
    expect(heroResistance(p, 'cold')).toBe(-100);
    expect(heroResistance(p, 'lightning', -100)).toBe(-20);
    expect(heroResistance(p, 'lightning', -40)).toBe(40);
  });

  test("Damage Reduced: physical only, at most 50% (SUnitDmg.cpp's Dam row, nMaxResValue 50)", () => {
    expect(physicalTaken({ damageReduced: 80 })).toBe(0.5);
    expect(physicalTaken({ damageReduced: 20 })).toBe(0.8);
  });

  test('Critical Strike, then Deadly Strike when it failed: 1 − (1 − CS)(1 − DS), at most every blow (SUnitDmg.cpp)', () => {
    const s = { ...strikeStats(hero('amazon')), crit: 0.3, deadly: 0.33 };
    expect(critChanceOf(s)).toBeCloseTo(0.531, 10);
    expect(critChanceOf({ ...s, crit: 1.4 })).toBe(1);
  });
});

describe('Chill, freeze and poison lengths (playerAfflictions.ts, combat.ts): HOR-1057, HOR-1058, HOR-1059', () => {
  // D2MOO SUnitDmg.cpp sgDamageStatTable: the cold length (Clen) and freeze length (Flen) rows read the defender's
  // cold resistance, poison length (Plen) STAT_ITEM_POISONLENGTHRESIST; SUNITDMG_ApplyResistancesAndAbsorb takes the
  // length × (100 − resistance)%, a player's with the difficulty's ResistPenalty (every row but Dam and Magc) and
  // clamped to −100 and her maximum.
  const at = (difficulty: World['difficulty'], resist: Player['resist'], poisonLengthReduced = 0) => {
    const world = castWorld('sorceress');
    world.difficulty = difficulty;
    world.player.resist = resist;
    world.player.poisonLengthReduced = poisonLengthReduced;
    return world;
  };

  test('with no cold resistance on Normal a chill and a freeze on her last their full length', () => {
    const world = at('normal', {});
    afflict(world, { type: 'cold', damage: 0, duration: 4 } as never);
    expect(world.afflictions.chill).toBe(4);
    // A freeze on her is a chill of its length (HOR-8238).
    const frozen = at('normal', {});
    freezePlayer(frozen, 2);
    expect(frozen.afflictions.chill).toBe(2);
  });

  test('her cold resistance shortens a chill: 50% halves it on Normal (HOR-1057)', () => {
    const world = at('normal', { cold: 50 });
    afflict(world, { type: 'cold', damage: 0, duration: 4 } as never);
    expect(world.afflictions.chill).toBe(2);
  });

  test("on Hell her penalty lengthens it: no cold resistance is −100%, twice as long; 75% shown (175 raw) a quarter (HOR-1057)", () => {
    const bare = at('hell', {});
    afflict(bare, { type: 'cold', damage: 0, duration: 4 } as never);
    expect(bare.afflictions.chill).toBe(8);
    const capped = at('hell', { cold: 175 });
    afflict(capped, { type: 'cold', damage: 0, duration: 4 } as never);
    expect(capped.afflictions.chill).toBe(1);
  });

  test("a freeze on her too (Diablo's Cold Touch): 50% cold resistance on Normal, half as long (HOR-1057)", () => {
    const world = at('normal', { cold: 50 });
    freezePlayer(world, 2);
    expect(world.afflictions.chill).toBe(1);
  });

  test('on Normal poison on her lasts its length less Poison Length Reduced, at most 75% off', () => {
    const world = at('normal', {});
    afflict(world, { type: 'pois', damage: 10, duration: 4 } as never);
    expect(world.afflictions.poison.left).toBe(4);
    const capped = at('normal', {}, 120);
    afflict(capped, { type: 'pois', damage: 10, duration: 4 } as never);
    expect(capped.afflictions.poison.left).toBe(1);
  });

  test("on Hell Poison Length Reduced takes the −100 penalty: none is twice as long, 75% is 1.25 times (HOR-1058)", () => {
    const bare = at('hell', {});
    afflict(bare, { type: 'pois', damage: 10, duration: 4 } as never);
    expect(bare.afflictions.poison.left).toBe(8);
    // Gear's 75% Poison Length Reduced: 75 − 100 = −25.
    const reduced = at('hell', {}, 75);
    afflict(reduced, { type: 'pois', damage: 10, duration: 4 } as never);
    expect(reduced.afflictions.poison.left).toBe(5);
  });

  test("Nightmare's −40: none 1.4 times, 75% 0.65 times; gear's Poison Length Reduced adds up as points (HOR-1058)", () => {
    const bare = at('nightmare', {});
    afflict(bare, { type: 'pois', damage: 10, duration: 10 } as never);
    expect(bare.afflictions.poison.left).toBeCloseTo(14, 10);
    const reduced = at('nightmare', {}, 75);
    afflict(reduced, { type: 'pois', damage: 10, duration: 10 } as never);
    expect(reduced.afflictions.poison.left).toBeCloseTo(6.5, 10);
    const p = hero('necromancer');
    wear(p, [{ stat: 'poisonLength', value: 50 }]);
    expect(p.poisonLengthReduced).toBe(50);
  });

  test("Half Freeze Duration halves what her cold resistance leaves, and Conviction's −cold lengthens it (HOR-1057)", () => {
    const world = at('normal', { cold: 50 });
    world.player.halfFreeze = 1;
    freezePlayer(world, 4);
    expect(world.afflictions.chill).toBe(1);
    const convicted = at('normal', {});
    convicted.afflictions.conviction = 50;
    convicted.afflictions.convictionLeft = 1;
    afflict(convicted, { type: 'cold', damage: 0, duration: 4 } as never);
    expect(convicted.afflictions.chill).toBe(6);
  });

  /** A monster of `cold`% cold resistance chilled by a 4 s cold hit on `difficulty`. */
  const chilled = (difficulty: World['difficulty'], cold: number) => {
    const e = dummy(60, 0);
    e.resists = { cold };
    const world = castWorld('sorceress', [e]);
    world.difficulty = difficulty;
    world.element = 'cold';
    damageEnemy(world, e, 1, 4);
    return e.chilledFor;
  };

  test("a monster's cold resistance shortens the hero's chill on it: 50% halves it, before the divisor", () => {
    expect(chilled('normal', 0)).toBe(4);
    expect(chilled('normal', 50)).toBe(2);
    expect(chilled('hell', 50)).toBe(0.5);
  });

  test("gear's Freezes Target on a monster of 50% cold resistance: half the freeze, half the chill a champion gets", () => {
    // Freezes Target 4 is a sure freeze; a roll of 99 makes it 2·(100 − 99) + 25 frames, 1.08 s (strikes.ts hitEffects).
    const struck = (rank: 'normal' | 'champion', cold: number) => {
      const e = dummy(600, 0);
      e.rank = rank;
      e.resists = { cold };
      const world = castWorld('sorceress', [e]);
      world.difficulty = 'normal';
      world.element = 'physical';
      strikeStats(world.player).freeze = 4;
      drawFrom(() => 0.995);
      try {
        strike(world, e, 1);
      } finally {
        drawWith(null);
      }
      return { world, e };
    };
    const bare = struck('normal', 0);
    const half = struck('normal', 50);
    bare.world.time += 0.6;
    half.world.time += 0.6;
    expect(isFrozen(bare.world, bare.e)).toBe(true);
    expect(isFrozen(half.world, half.e)).toBe(false);
    expect(struck('champion', 0).e.chilledFor).toBeCloseTo(1.08, 10);
    expect(struck('champion', 50).e.chilledFor).toBeCloseTo(0.54, 10);
  });
});

describe("Magic Find's diminishing (items.ts qualityChance): HOR-1061", () => {
  // D2MOO Items.cpp, the quality roll: MF × 250/(MF + 250) on uniques, × 500/(MF + 500) on sets, × 600/(MF + 600) on
  // rares, whole on magic; Gold Find has none.
  test("the factors are D2's, and Magic Find's own diminishing matches", () => {
    expect(MF_FACTOR).toEqual({ unique: 250, set: 500, rare: 600 });
    expect(diminishedMagicFind(300, MF_FACTOR.unique)).toBe(136);
    expect(diminishedMagicFind(300, MF_FACTOR.rare)).toBe(200);
  });

  // A Ring (itemratio.txt LoD row: Rare 100, divisor 2, min 3200) at item level 85: (100 − 84/2) × 128 = 7424, 1 in 58.
  // D2 divides by 100 + the diminished MF and only then floors it at RareMin: nRareBase = max(12800 × 58 / 300, 3200).
  const ringRare = (mf: number) => qualityChance(itemRatioOf({ code: 'rin' }).rare, 85, 1, diminishedMagicFind(mf, MF_FACTOR.rare));

  test("D2 floors the chance at RareMin after Magic Find: never better than 3200, 1 rare in 25", () => {
    expect(ringRare(0)).toBe(7424);
    expect(ringRare(100)).toBe(4012); // 742400 / (100 + 85), above the min: Magic Find works until it
    expect(ringRare(300)).toBe(3200);
    expect(ringRare(1000)).toBe(3200);
  });
});

describe('+skills (itemStats.ts, upgrades.ts, shrines.ts): HOR-1056, HOR-1062, HOR-1063, HOR-1064', () => {
  const HYDRA = 62;
  const LYCANTHROPY = 224;
  const desc = (priority: number, func: number, val: number, pos: string) => ({ priority, func, val, pos, neg: pos, str2: '' });
  const TABLES: ItemStatData = {
    ...ITEM_STATS,
    stats: { ...ITEM_STATS.stats, item_reanimate: desc(17, 23, 1, 'Reanimate as:') },
    skills: {
      ...ITEM_STATS.skills,
      [HYDRA]: { name: 'Hydra', skill: 'Hydra', cls: 'sor', reqlevel: 30, maxlvl: 20 },
      [LYCANTHROPY]: { name: 'Lycanthropy', skill: 'Shape Shifting', cls: 'dru', reqlevel: 1, maxlvl: 20 },
    },
  };
  beforeEach(() => useItemStats(TABLES));
  afterEach(() => useItemStats(null));
  const mods = (stats: ItemStat[]) => statMods(stats);

  // D2MOO D2Skills.cpp SKILLS_GetBonusSkillLevel: on a skill of the player's own class, STAT_ITEM_NONCLASSSKILL's bonus
  // is held to 3 (another class's is whole, as the skill has no hard points to add to). HOR-1056 had D2's; HOR-4792 (the
  // owner, 30 Oct: "+N gives N") gives all of it on every class, as a single skill's line.
  test("an oskill gives its own class all of it, unlike D2's +3: Dragonscale's Hydra, Wolfhowl's Lycanthropy", () => {
    const sorceress = hero('sorceress');
    wear(sorceress, mods([{ stat: 'item_nonclassskill', value: 10, param: HYDRA }]));
    expect(sorceress.skillLevels?.hydra).toBe(10);
    const druid = hero('druid');
    wear(druid, mods([{ stat: 'item_nonclassskill', value: 6, param: LYCANTHROPY }]));
    expect(druid.skillLevels?.shapeShifting).toBe(6);
  });

  // D2Skills.cpp: STAT_ITEM_ELEMSKILL by the skill's EType, any class's skill, passive or not (HOR-1062). skills.txt
  // 1.14d: Fire Mastery, Warmth, Enchant and Fire Claws are EType fire; Telekinesis ltng, Holy Shock ltng.
  test("D2's +Fire Skills raise every fire skill, passives too: Fire Mastery, Warmth, Enchant, the Druid's Fire Claws", () => {
    const p = hero('sorceress');
    wear(p, [{ stat: 'fireSkills', value: 1 }]);
    expect(p.elementSkills.fire).toBe(1);
    expect(passiveBonus(p, 'fireMastery')).toBe(1);
    expect(passiveBonus(p, 'warmth')).toBe(1);
    expect(passiveBonus(p, 'enchant')).toBe(1);
    // Not another element's: Cold Mastery has no EType in skills.txt, and Telekinesis is lightning.
    expect(passiveBonus(p, 'coldMastery')).toBe(0);
    expect(passiveBonus(p, 'telekinesis')).toBe(0);
    const druid = hero('druid');
    wear(druid, [{ stat: 'fireSkills', value: 1 }]);
    expect(passiveBonus(druid, 'fireClaws')).toBe(1);
    expect(passiveBonus(druid, 'rabies')).toBe(0);
  });

  test("+Lightning Skills reach Telekinesis and Holy Shock (EType ltng), and Fire Skills Holy Fire, not Holy Freeze", () => {
    const sorceress = hero('sorceress');
    wear(sorceress, [{ stat: 'lightningSkills', value: 2 }]);
    expect(passiveBonus(sorceress, 'telekinesis')).toBe(2);
    expect(passiveBonus(sorceress, 'fireMastery')).toBe(0);
    const paladin = hero('paladin');
    wear(paladin, [{ stat: 'lightningSkills', value: 1 }, { stat: 'fireSkills', value: 2 }]);
    expect(passiveBonus(paladin, 'holyShock')).toBe(1);
    expect(passiveBonus(paladin, 'holyFire')).toBe(2);
    expect(passiveBonus(paladin, 'holyFreeze')).toBe(0);
    expect(passiveBonus(paladin, 'might')).toBe(0);
  });

  /** A Skill Shrine taken by `p`, shrines.txt 1.14d's row (Arg0 2). */
  function skillShrine(p: Player) {
    const types: ShrineTypes = { skill: { name: 'Skill Shrine', message: '', sound: '', duration: 96, arg: 2, rarity: 2 } };
    const world = { player: p, time: 0, missiles: [], art: { missiles: {} } } as unknown as World;
    (globalThis as { document?: unknown }).document ??= { getElementById: () => null };
    const s = new Shrines(types, () => false);
    (s as unknown as { startBuff(w: World, id: string): void }).startBuff(world, 'skill');
    return s;
  }

  // D2MOO D2Skills.cpp SKILLS_GetBonusSkillLevel: STATE_SHRINE_SKILL adds 2; shrines.txt's Skill Shrine Arg0 is 2.
  test("D2's Skill Shrine gives +2 to all skills (HOR-1063), and takes them back when it ends", () => {
    const p = hero('sorceress');
    const s = skillShrine(p);
    expect(p.allSkills).toBe(2);
    (s as unknown as { endBuff(): void }).endBuff();
    expect(p.allSkills).toBe(0);
  });

  // itemstatcost.txt item_reanimate: descfunc 23, "Reanimate as:" with the monster its param names (Tomb Reaver's 10%
  // Returned, monstats.txt row 1). HOR-1064: its box had no line at all; it reads grey, as it has no effect here yet.
  test("Tomb Reaver's box shows D2's \"10% Reanimate as: Returned\", greyed, as every other property with no effect", () => {
    const stat = { stat: 'item_reanimate', value: 10, param: 1 };
    expect(describeStats([stat], 60)).toEqual([expect.objectContaining({ text: '10% Reanimate as: Returned', inert: true })]);
    expect(mods([stat])).toEqual([]);
  });
});

describe('Curses on a monster: HOR-1065, moot since HOR-1110', () => {
  // states.txt 1.14d: battlecry, cloaked (Cloak of Shadows) and taunt have curse 1, as amplifydamage and the
  // Necromancer's do; a monster carries one curse state, a new one replacing the last. The user's call (HOR-1110): here
  // they stack, each different curse holding at once (tests/curseStack.test.ts).
  test("a Battle Cry on a monster that gear's Amplify Damage cursed holds beside it: both at once", () => {
    const e = dummy(60, 0);
    const world = castWorld('barbarian', [e]);
    world.grid.insert(e);
    // Lacerator's, Atma's Scarab's or The Gavel of Pain's Amplify Damage, cast by the Necromancer's kit (gearSkills.ts).
    expect(SKILLS.amplifyDamage.cast(world, 1)).toBe(true);
    expect(resistance(world, e, 'physical')).toBe(-100);
    expect(SKILLS.battleCry.cast(world, 1)).toBe(true);
    expect(resistance(world, e, 'physical')).toBe(-100);
    expect(e.damageTaken ?? 1).toBeGreaterThan(1);
  });
});

// Two Discord reports (19 Oct), checked.
describe("A report on Raven Frost's Cannot Be Frozen: HOR-1067", () => {
  test("Raven Frost's row gives Cannot Be Frozen, and it stops every cold hit's chill and every freeze, as D2's (SUnitDmg.cpp zeroes both lengths)", () => {
    useItemStats(ITEM_STATS);
    const p = hero('sorceress');
    wear(p, statMods([{ stat: 'item_cannotbefrozen', value: 1 }]));
    useItemStats(null);
    expect(p.cannotBeFrozen).toBe(1);
    const world = castWorld('sorceress', [], p);
    afflict(world, { type: 'cold', damage: 0, duration: 4 } as never);
    freezePlayer(world, 2);
    expect(world.afflictions.chill).toBe(0);
    expect(world.afflictions.frozen).toBe(0);
    expect(afflictionTint(world)).toBeNull();
  });

  /** A spider (D2's SpiderLay, its A2) whose web lands on a hero who Cannot Be Frozen. */
  function webbed() {
    const spider = dummy(100, 0);
    const anim = { framesPerDirection: 4, fps: 25, directions: 1, frames: [[Texture.EMPTY, Texture.EMPTY, Texture.EMPTY, Texture.EMPTY]], events: { 1: 4 } };
    Object.assign(spider, { mode: 'cast', skill: 'web', anim, frame: -1, modeTime: 0, sprite: { destroy() {}, position: { set() {} }, texture: null } });
    const world = castWorld('sorceress', [spider]);
    world.player.cannotBeFrozen = 1;
    for (let i = 0; i < 6; i++) updateEnemies(world, 1 / 25);
    return world;
  }

  // It was a chill (HOR-1067): under Cannot Be Frozen she turned cold-blue (0x8fc8ff) and ran at half speed for 2.5 s.
  // skills.txt 1.14d SpiderLay: auratargetstate slowed (velocitypercent), and states.txt's slowed has no blue and no
  // colorshift, where cold, freeze and holywindcold have both. D2's Cannot Be Frozen doesn't stop it either (it isn't
  // a cold length), but it never draws her as chilled.
  test("a web slows her as D2's 'slowed' state: half speed for 2.5 s under Cannot Be Frozen, no chill and no cold tint", () => {
    const world = webbed();
    expect(world.afflictions.webbed).toBe(2.5);
    expect(world.afflictions.chill).toBe(0);
    expect(chillSlow(world)).toBe(0.5);
    expect(afflictionTint(world)).toBeNull();
  });

  test('the web wears off on its own, beside a chill that wears off first', () => {
    const world = webbed();
    world.afflictions.chill = 1;
    updatePlayerAfflictions(world, 1);
    expect(world.afflictions.webbed).toBeCloseTo(1.5, 10);
    expect(afflictionTint(world)).toBeNull();
    updatePlayerAfflictions(world, 2);
    expect(world.afflictions.webbed).toBe(0);
    expect(chillSlow(world)).toBe(1);
  });

  // D2MOO SkillPal.cpp SKILLS_AuraCallback_HolyFreeze puts holywindcold (blue, velocitypercent) on a player with no
  // Cannot Be Frozen check: D2's Holy Freeze slows her through it, as here. D2 tints her blue for it too, which six
  // reports read as Raven Frost failing: under Cannot Be Frozen the slow draws no blue, and the debuff row says it's
  // a slow, not a freeze (HOR-2991).
  test("a monster's Holy Freeze still slows her under Cannot Be Frozen, as D2's does, without a chill's blue", () => {
    const world = castWorld('sorceress', []);
    world.afflictions.holyFreeze = 40;
    world.afflictions.holyFreezeLeft = 1;
    expect(afflictionTint(world)).toBe(0x8fc8ff);
    world.player.cannotBeFrozen = 1;
    expect(chillSlow(world)).toBeCloseTo(0.6, 10);
    expect(afflictionTint(world)).toBeNull();
  });
});

describe('Player report: the damage shown counts a critical chance past 100% (skillDamage.ts): HOR-1068', () => {
  /** The character screen's Bash a second for a Barbarian at critical strike chance `crit`, with `dexterity` on gear. */
  function bashPerSecond(crit: number, dexterity = 0) {
    const p = hero('barbarian');
    if (dexterity) wear(p, [{ stat: 'dexterity', value: dexterity }]);
    strikeStats(p).crit = crit;
    strikeStats(p).deadly = 0.3;
    return shownDamage(p, build({ bash: 1 }), { id: 'bash', level: 1 })!;
  }

  test('the shown crit chance is Critical Strike then Deadly Strike, held to 100%: 150% counts as 100%', () => {
    expect(bashPerSecond(0.5).crit).toBeCloseTo(0.65, 10);
    expect(bashPerSecond(1).crit).toBe(1);
    expect(bashPerSecond(1.5).crit).toBe(1);
    expect(bashPerSecond(1.5).perSecond).toBeCloseTo(bashPerSecond(1).perSecond!, 10);
  });

  // What the player saw: +100 Dexterity raised his Bash by 60% with crit capped, Dexterity's +0.6% weapon damage a
  // point on any weapon. weapons.txt 1.14d DexBonus (D2's own install, read for HOR-1068): 100 on bows and crossbows,
  // 75 on claws, daggers, javelins and throwing weapons, 50 on the Amazon's spears and javelins, 0 on axes, swords,
  // maces, hammers, polearms, spears, staves, wands and orbs; StrBonus 0 on bows and crossbows, 75 on claws, daggers,
  // javelins and throwing weapons, 80 on the Amazon's spears and javelins, 110 on hammers, 100 on the rest. The
  // Barbarian's Hand Axe takes nothing from Dexterity in D2.
  test("D2's Dexterity adds no damage to an axe's blow: with crit capped, +100 Dexterity leaves his Bash as it was", () => {
    const capped = bashPerSecond(1).perSecond!;
    expect(bashPerSecond(1, 100).perSecond!).toBeCloseTo(capped, 6);
  });

  /** The character screen's Multiple Shot a second for an Amazon holding `base` (none: her Short Bow), `mods` on a ring. */
  function shotPerSecond(base: string | null, mods: Mod[] = []) {
    const p = hero('amazon');
    const weapon: Item | undefined = base ? { id: 'w', base, type: 'weapon', rarity: 'normal', name: base, level: 1, mods: [] } : undefined;
    applyGear(p, gearTotals({ ring1: ring(mods), ...(weapon && { weapon }) }), 1);
    strikeStats(p).crit = 1;
    return shownDamage(p, build({ multipleShot: 1 }), { id: 'multipleShot', level: 1 })!.perSecond!;
  }

  /** What +100 of `stat` adds to her Multiple Shot holding `base`: a share of a pool of 1, a level-1 Amazon's. */
  const share = (base: string | null, stat: 'strength' | 'dexterity') => shotPerSecond(base, [{ stat, value: 100 }]) / shotPerSecond(base) - 1;

  test("a bow's arrows take Dexterity's whole share and none of Strength's, her starting Short Bow's too", () => {
    for (const bow of [null, 'Short Bow', 'Long Bow', 'Stag Bow', 'Light Crossbow']) {
      expect(share(bow, 'strength'), String(bow)).toBeCloseTo(0, 6);
      expect(share(bow, 'dexterity'), String(bow)).toBeCloseTo(0.6, 6);
    }
  });

  test("claws, daggers and javelins take three quarters of each, the Amazon's own javelins 80 and 50, a hammer 110% of Strength's", () => {
    expect(share('Katar', 'strength')).toBeCloseTo(0.75, 6);
    expect(share('Katar', 'dexterity')).toBeCloseTo(0.6 * 0.75, 6);
    expect(share('Dagger', 'dexterity')).toBeCloseTo(0.6 * 0.75, 6);
    expect(share('Javelin', 'strength')).toBeCloseTo(0.75, 6);
    expect(share('Maiden Javelin', 'strength')).toBeCloseTo(0.8, 6);
    expect(share('Maiden Javelin', 'dexterity')).toBeCloseTo(0.6 * 0.5, 6);
    expect(share('War Hammer', 'strength')).toBeCloseTo(1.1, 6);
    expect(share('War Hammer', 'dexterity')).toBeCloseTo(0, 6);
    expect(share('Hand Axe', 'strength')).toBeCloseTo(1, 6);
    expect(share('Hand Axe', 'dexterity')).toBeCloseTo(0, 6);
  });

  test("the starting weapons' StrBonus and DexBonus are attack.ts's, as D2's charstats.txt gives each class", () => {
    for (const cls of ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const) {
      expect(heldBonus(hero(cls)), cls).toEqual({ str: STARTING_WEAPONS[cls].strBonus / 100, dex: STARTING_WEAPONS[cls].dexBonus / 100 });
    }
  });
});
