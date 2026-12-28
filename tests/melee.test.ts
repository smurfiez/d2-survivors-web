// Multi-target melee by D2 1.14's rules (HOR-1259, docs/audits/2026-10-20-melee.md): each fix holds D2's numbers,
// from missiles.txt and skills.txt (written here by hand, their table and column named) and D2MOO's server code.
import { describe, expect, test } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { d2Average } from '../src/game/classes/d2Damage.ts';
import {
  ICE_CUBE_LIFE,
  ICE_CUBE_REACH,
  ICE_CUBE_TRIES,
  ICE_FREEZE,
  ICE_SHATTER,
  PHOENIX_CHAIN_HITS,
  PHOENIX_CHAIN_JUMP,
  PHOENIX_CHAIN_LIFE,
  PHOENIX_CHAIN_SPEED,
  PHOENIX_CHAINS,
  PHOENIX_FREEZE,
  PHOENIX_ICE,
  PHOENIX_ICE_LIFE,
  PHOENIX_ICE_SPEED,
  PHOENIX_LIGHTNING,
  PHOENIX_METEOR_REACH,
  PHOENIX_SHARDS,
  THUNDER_BOLT_SHARE,
  THUNDER_BOLTS,
  THUNDER_NOVA,
  THUNDER_NOVA_REACH,
  THUNDER_NOVA_SHARE,
} from '../src/game/classes/assassin.ts';
import { isFrozen, isPoisoned } from '../src/game/afflictions.ts';
import { RABIES_HOP, RABIES_HOP_EVERY, RABIES_HOP_SQUARE, RABIES_LEAST } from '../src/game/classes/druid.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { FEND_MOST } from '../src/game/classes/amazon.ts';
import { seedRandom } from './random.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { CHARGED_BOLT_LIFE, CHARGED_BOLT_SPEED } from '../src/game/classes/sorceress.ts';
import type { World } from '../src/game/types.ts';

/**
 * Plays a charge-up until its first release (the fourth blow) has let go, by what it leaves flying or by the fourth
 * blow on `target`: the world is left as it is that frame.
 */
function untilRelease(world: World, id: 'clawsOfThunder' | 'royalStrike' | 'bladesOfIce', seconds = 6, target?: Dummy) {
  let released = false;
  castFor(world, build({ [id]: 1 }), seconds, (w) => (released = w.rings.length > 0 || w.projectiles.length > 0 || (target?.hits.length ?? 0) >= 4));
  return released;
}

describe("Claws of Thunder's release (HOR-1259)", () => {
  test("missiles.txt: the nova 238 and a bolt 370 against the skill's 390 lightning at 20 points (HitShift 8)", () => {
    // skills.txt Claws of Thunder EMin 1, EMax 80, EMaxLev 20/40/60/80/100; clawsofthundernova EMax 30, 15/25/35/45/65;
    // clawsofthunderbolt EMax 40, 20/40/60/80/100.
    const hit = d2Average(1, [0, 0, 0, 0, 0], 80, [20, 40, 60, 80, 100], 8)(20);
    const nova = d2Average(1, [0, 0, 0, 0, 0], 30, [15, 25, 35, 45, 65], 8)(20);
    const bolt = d2Average(1, [0, 0, 0, 0, 0], 40, [20, 40, 60, 80, 100], 8)(20);
    expect([Math.round(hit), Math.round(nova), Math.round(bolt)]).toEqual([391, 238, 371]);
    expect(THUNDER_NOVA_SHARE).toBeCloseTo(nova / hit, 6);
    expect(THUNDER_BOLT_SHARE).toBeCloseTo(bolt / hit, 6);
  });

  test("16 bolts (D2's 64-slot ring at stride Param1 4), flying as her Charged Bolt's row; a nova out to D2's Nova row", () => {
    // Nova: Vel 24, Range 13 at the game's Fire Bolt scale (0.59 px a Vel·frame) is ≈183 px.
    expect(THUNDER_NOVA_REACH).toBeGreaterThanOrEqual(180);
    const target = dummy(40, 0);
    const world = castWorld('assassin', [target]);
    expect(untilRelease(world, 'clawsOfThunder')).toBe(true);
    // The frame it let go: three charges, so the nova and all the bolts.
    const bolts = world.projectiles.filter((p) => p.kind === 'clawsOfThunder');
    expect(bolts).toHaveLength(THUNDER_BOLTS);
    for (const b of bolts) {
      expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(CHARGED_BOLT_SPEED, 6);
      expect(b.life).toBeGreaterThan(CHARGED_BOLT_LIFE - 0.05);
      // The struck monster takes the nova, never a bolt (their NextDelay of 4: the Amazon Basin).
      expect(b.hits.has(target)).toBe(true);
    }
    const [ring] = world.rings;
    expect(ring.maxRadius).toBe(THUNDER_NOVA_REACH);
    expect(ring.damage / bolts[0].damage).toBeCloseTo(THUNDER_NOVA_SHARE / THUNDER_BOLT_SHARE, 6);
  });

  test('the monster it struck takes the lightning and the nova, at full strength', () => {
    const target = dummy(40, 0);
    const world = castWorld('assassin', [target]);
    untilRelease(world, 'clawsOfThunder');
    castFor(world, build({}), 1);
    const release = Math.max(...target.hits);
    // The lightning is the release's largest hit; the nova's is that times D2's share.
    expect(target.hits.some((h) => Math.abs(h - release * THUNDER_NOVA_SHARE) < 1e-6)).toBe(true);
    expect(release).toBeGreaterThan(THUNDER_NOVA * 0.99);
  });

  test("its bolts carry on into the pack: a monster beyond the nova's reach is struck", () => {
    // A wall of big monsters at 320 px all round, past the nova: wandering bolts find them.
    const ring = Array.from({ length: 24 }, (_, i) => dummy(40 + Math.cos((i / 24) * Math.PI * 2) * 320, Math.sin((i / 24) * Math.PI * 2) * 320, 40));
    const target = dummy(40, 0);
    const world = castWorld('assassin', [target, ...ring]);
    castFor(world, build({ clawsOfThunder: 1 }), 6);
    expect(ring.filter((e) => e.hits.length > 0).length).toBeGreaterThan(4);
  });
});

describe("Phoenix Strike's charges (HOR-1259)", () => {
  test("missiles.txt: the meteor 384, a chain lightning bolt 371 and a chaos ice bolt 166 at 20 points", () => {
    // royalstrikemeteor EMin 20, 10/19/29/38/46, EMax 40, 10/21/33/42/50; royalstrikechainlightning EMin 1, EMax 40,
    // 20/40/60/80/100; royalstrikechaosice EMin 16, 4/8/12/20/28, EMax 32, 4/8/13/21/29. All HitShift 8.
    const meteor = d2Average(20, [10, 19, 29, 38, 46], 40, [10, 21, 33, 42, 50], 8)(20);
    const chain = d2Average(1, [0, 0, 0, 0, 0], 40, [20, 40, 60, 80, 100], 8)(20);
    const ice = d2Average(16, [4, 8, 12, 20, 28], 32, [4, 8, 13, 21, 29], 8)(20);
    expect([meteor, chain, ice].map(Math.round)).toEqual([384, 371, 166]);
    expect(PHOENIX_LIGHTNING).toBeCloseTo(chain / meteor, 6);
    expect(PHOENIX_ICE).toBeCloseTo(ice / meteor, 6);
  });

  test("D2's sizes: skills.txt Royal Strike and its missiles at the game's scale (16 px a subtile, Fire Bolt's flight)", () => {
    // royalstrikemeteor sHitPar1 6 subtiles; Param6 10 → 7 bolts; calc1 = Param2 6 jumps after the first hit, within
    // aurarangecalc = Param1 8 subtiles; royalstrikechainlightning Vel 30, Range 60; Param5 16 royalstrikechaosice,
    // Vel 16, Range 40; ELen 100 frames, ELevLen 10/15/20: 370 frames at 20 points.
    expect(PHOENIX_METEOR_REACH).toBe(6 * 16);
    expect([PHOENIX_CHAINS, PHOENIX_CHAIN_HITS, PHOENIX_CHAIN_JUMP]).toEqual([7, 7, 8 * 16]);
    expect(PHOENIX_CHAIN_SPEED * PHOENIX_CHAIN_LIFE).toBeCloseTo(1058, 0);
    expect([PHOENIX_SHARDS, PHOENIX_ICE_SPEED]).toEqual([16, 336]);
    expect(PHOENIX_ICE_LIFE).toBeCloseTo(1.12, 6);
    expect(PHOENIX_FREEZE).toBeCloseTo((100 + 7 * 10 + 8 * 15 + 4 * 20) / 25, 6);
  });

  test('each charging blow lets its own charge go (a D2 player releasing each in turn): the meteor, the chain, the ice', () => {
    const target = dummy(40, 0);
    const world = castWorld('assassin', [target]);
    const learned = build({ royalStrike: 1 });
    const bolts = () => world.projectiles.filter((p) => !p.dead);
    // Each blow lands halfway through its cast: a quarter second on, what it let go is in the air.
    castOnce(world, learned, 'royalStrike', 0.25);
    expect(bolts()).toHaveLength(0);
    castOnce(world, learned, 'royalStrike', 0.25);
    expect(bolts().map((p) => Math.round(Math.hypot(p.vx, p.vy)))).toEqual(Array(PHOENIX_CHAINS).fill(PHOENIX_CHAIN_SPEED));
    castOnce(world, learned, 'royalStrike', 2);
    castOnce(world, learned, 'royalStrike', 0.25);
    expect(bolts()).toHaveLength(PHOENIX_SHARDS);
  });

  test('the fourth blow lets three charges go: the chaos ice alone (no prgstack), none at the monster struck', () => {
    const target = dummy(40, 0);
    const world = castWorld('assassin', [target]);
    const learned = build({ royalStrike: 1 });
    for (let i = 0; i < 3; i++) castOnce(world, learned, 'royalStrike', 2);
    expect(world.projectiles.filter((p) => !p.dead)).toHaveLength(0);
    castOnce(world, learned, 'royalStrike', 0.25);
    const live = world.projectiles.filter((p) => !p.dead);
    expect(live).toHaveLength(PHOENIX_SHARDS);
    expect(live.every((p) => p.hits.has(target) && Math.round(Math.hypot(p.vx, p.vy)) === PHOENIX_ICE_SPEED)).toBe(true);
    expect(world.rings).toHaveLength(0);
  });

  test('the meteor: its fire on all within 6 subtiles', () => {
    const target = dummy(40, 0);
    // Its centre 100 px off the one struck: within D2's 96 px and its own body, past the 70 it was.
    const aside = dummy(40, 100);
    const world = castWorld('assassin', [target, aside]);
    castOnce(world, build({ royalStrike: 1 }), 'royalStrike', 0.7);
    expect(aside.hits.length).toBeGreaterThan(0);
  });

  test('a finisher on two charges sends 7 chain lightning bolts, each striking 7 monsters a jump apart', () => {
    const target = dummy(40, 0);
    // A line of monsters 100 px apart off to the right: one bolt meets the first and jumps down the line.
    const line = Array.from({ length: 10 }, (_, i) => dummy(160 + i * 100, 0));
    const world = castWorld('assassin', [target, ...line]);
    const learned = build({ royalStrike: 1, dragonTalon: 1 });
    castOnce(world, learned, 'royalStrike', 0.7);
    castOnce(world, learned, 'royalStrike', 0.7);
    castOnce(world, learned, 'dragonTalon', 3);
    expect(line.filter((e) => e.hits.length > 0)).toHaveLength(PHOENIX_CHAIN_HITS);
  });

  test('its chaos ice freezes what it hits', () => {
    const target = dummy(40, 0);
    const around = Array.from({ length: 16 }, (_, i) => dummy(40 + Math.cos((i / 16) * Math.PI * 2) * 120, Math.sin((i / 16) * Math.PI * 2) * 120));
    const world = castWorld('assassin', [target, ...around]);
    const learned = build({ royalStrike: 1 });
    // The meteor and the chain first; then the third blow's ice.
    castOnce(world, learned, 'royalStrike', 2);
    castOnce(world, learned, 'royalStrike', 2);
    const before = around.map((e) => e.hits.length);
    castOnce(world, learned, 'royalStrike', 0.8);
    const struck = around.filter((e, i) => e.hits.length > before[i]);
    expect(struck.length).toBeGreaterThan(4);
    for (const e of struck) expect(isFrozen(world, e)).toBe(true);
  });

});

describe("Blades of Ice's release (HOR-1259)", () => {
  test("skills.txt: cubes at prgcalc3² = 9 tries within Param2 3 subtiles, Range 30 frames, frozen for ELen 100 + 10 a level", () => {
    expect([ICE_CUBE_TRIES, ICE_CUBE_REACH]).toEqual([9, 3 * 16]);
    expect(ICE_CUBE_LIFE).toBeCloseTo(1.2, 6);
    expect(ICE_FREEZE).toBeCloseTo(290 / 25, 6);
  });

  /** A pack round the monster it strikes, the nearest her: four close in (within the cubes' 48 px) and one beyond. */
  function pack() {
    const target = dummy(30, 0);
    const close = [dummy(30, 30), dummy(30, -30), dummy(60, 0), dummy(55, 25)].map((e) => Object.assign(e, { radius: 8 }));
    const far = dummy(30, 130);
    return { target, close, far, world: castWorld('assassin', [target, ...close, far]) };
  }

  test("three charges: its cold and the shatter on the monster struck, the shatter on the pack, no more damage from the cubes", () => {
    const { target, far, world } = pack();
    expect(untilRelease(world, 'bladesOfIce', 6, target)).toBe(true);
    castFor(world, build({}), 1.5);
    const shatter = Math.max(...far.hits);
    expect(far.hits).toHaveLength(1);
    // The monster struck: three claw blows, the fourth, its cold and the shatter.
    expect(target.hits).toHaveLength(6);
    expect(target.hits.filter((h) => Math.abs(h - shatter) < 1e-6)).toHaveLength(2);
    expect(shatter).toBeGreaterThan(ICE_SHATTER * 0.99);
  });

  test('its cubes freeze the monsters close round it, and only them', () => {
    let frozen = 0;
    for (let seed = 1; seed <= 20; seed++) {
      seedRandom(seed);
      const { target, close, far, world } = pack();
      untilRelease(world, 'bladesOfIce', 6, target);
      castFor(world, build({}), 0.3);
      frozen += close.filter((e) => isFrozen(world, e)).length;
      expect(isFrozen(world, far)).toBe(false);
    }
    // About 7 cubes in a 48 px disc: most of the four close in are caught.
    expect(frozen / 20).toBeGreaterThan(1);
  });
});

describe("Fury's blows move on (HOR-1259)", () => {
  // skills.txt Fury: srvdofunc 13 (D2MOO SrvDo013), whose next blow searches the monsters within weapon range + 4
  // again, the dying and the dead filtered out: a blow whose monster has fallen goes to the next one living.
  test('when the monsters its blows were dealt to fall, every blow goes to one still standing', () => {
    const first = dummy(30, 0);
    const second = dummy(30, 30);
    const third = dummy(0, 34);
    const world = castWorld('druid', [first, second, third]);
    // The form's Attack Rating is crit chance: none here, so every blow is a plain one.
    strikeStats(world.player).crit -= 1;
    const learned = build({ fury: 1 });
    // His first cast is his flurry (HOR-3151: no shift before it).
    castOnce(world, learned, 'fury', 1 / 60);
    // The flurry's first blow has landed on the nearest; then two of the three fall before the rest.
    expect(first.hits).toHaveLength(1);
    const blow = Math.max(...first.hits);
    second.dead = true;
    third.dead = true;
    castFor(world, build({}), 2);
    expect(first.hits.filter((h) => Math.abs(h - blow) < 1e-6)).toHaveLength(5);
  });

  test('with no monster left in reach the flurry ends: no blow is swung at the dead', () => {
    const first = dummy(30, 0);
    const world = castWorld('druid', [first]);
    const learned = build({ fury: 1 });
    castOnce(world, learned, 'fury', 1 / 60);
    expect(first.hits).toHaveLength(1);
    first.dead = true;
    castFor(world, build({}), 2);
    expect(first.hits).toHaveLength(1);
  });
});

describe('Rabies spreads as D2\'s (HOR-1259)', () => {
  test("missiles.txt: rabiesplague's Param1 4 frames and Param2 7 subtiles; rabiescontagion Vel 5 for 20 frames; 10 frames at least", () => {
    expect(RABIES_HOP_EVERY).toBeCloseTo(0.16, 6);
    expect(RABIES_HOP_SQUARE).toBe(7 * 16);
    // Fire Bolt's Vel 20 is 420 px/s and its 50 frames 1.4 s here (sorceress.ts).
    expect(RABIES_HOP).toBeCloseTo(58.8, 6);
    expect(RABIES_LEAST).toBeCloseTo(0.4, 6);
  });

  test('a bitten monster that lives passes it on to those around it, and they on to theirs', () => {
    seedRandom(3);
    const bitten = dummy(60, 0);
    // Past the werewolf's sweep, 40 px behind the one he bites, and one more 40 px past them.
    const around = [dummy(100, 0), dummy(95, 30), dummy(95, -30)];
    const beyond = dummy(140, 0);
    const world = castWorld('druid', [bitten, ...around, beyond]);
    syncPassives(world.player, { rabies: 3 });
    const learned = build({ wearwolf: 1 }, { rabies: 3 });
    castOnce(world, learned, 'wearwolf', 0.5);
    castOnce(world, learned, 'wearwolf', 0.5);
    expect(isPoisoned(world, bitten)).toBe(true);
    // No claw reached them: what they take is the poison's ticks.
    for (const e of [...around, beyond]) expect(e.hits.every((h) => h < 1)).toBe(true);
    // The bite lasts 4 s, and what it passes on lasts no longer: who carried it at any time.
    const caught = new Set<Dummy>();
    castFor(world, build({}), 3.5, (w) => {
      for (const e of [...around, beyond]) if (isPoisoned(w, e)) caught.add(e);
    });
    expect(around.filter((e) => caught.has(e)).length).toBeGreaterThanOrEqual(2);
    expect(caught.has(beyond)).toBe(true);
    expect(bitten.dead).toBe(false);
  });
});

describe("Fend's reach (HOR-1259)", () => {
  /** `n` monsters round her, 50 px off, and one more a little further. */
  const ring = (n: number) => [
    ...Array.from({ length: n }, (_, i) => dummy(Math.cos((i / n) * Math.PI * 2) * 50, Math.sin((i / n) * Math.PI * 2) * 50)),
    dummy(62, 0),
  ];

  test('a thrust at each monster around, up to 12 (skills.txt Fend calc1 12, D2MOO SrvSt09)', () => {
    expect(FEND_MOST).toBe(12);
    const around = ring(14);
    castOnce(castWorld('amazon', around), build({ fend: 1 }), 'fend', 1);
    expect(around.filter((e) => e.hits.length === 1)).toHaveLength(12);
    expect(around.every((e) => e.hits.length <= 1)).toBe(true);
  });

  test('a thrust whose monster has fallen goes to one in reach not yet struck (SrvDo013 searches again)', () => {
    const around = ring(12);
    const extra = around[12];
    const world = castWorld('amazon', around);
    const learned = build({ fend: 1 });
    // Cast, then the first thrust lands; every other monster it planned falls before its own.
    castOnce(world, learned, 'fend', 0.06);
    const first = around.find((e) => e.hits.length > 0)!;
    for (const e of around) if (e !== first && e !== extra) e.dead = true;
    castFor(world, build({}), 1);
    expect(extra.hits).toHaveLength(1);
    expect(first.hits).toHaveLength(1);
  });
});

describe("Zeal's blows move on (HOR-1259)", () => {
  // skills.txt Zeal: srvdofunc 13, as Fury's and Fend's: after each blow the next goes to the next monster within
  // weapon range + 4, so they go round those in reach; a monster alone takes them all (skillld106: "attacks several
  // adjacent enemies with one attack").
  test('its blows go round the monsters in reach, one each in turn', () => {
    const near = [dummy(30, 0), dummy(30, 30), dummy(0, 34), dummy(-30, 0), dummy(-30, 30)];
    const world = castWorld('paladin', near);
    // Level 2: D2's 5 blows at its 5 points (zealHits, HOR-5324), one on each of the five.
    castOnce(world, build({ zeal: 2 }), 'zeal', 1);
    expect(near.map((e) => e.hits.length)).toEqual([1, 1, 1, 1, 1]);
  });

  test('a monster alone takes every blow', () => {
    const alone = dummy(30, 0);
    castOnce(castWorld('paladin', [alone]), build({ zeal: 2 }), 'zeal', 1);
    expect(alone.hits).toHaveLength(5);
  });

  test('a boss takes every blow, the pack beside him none (as Fury)', () => {
    const boss = Object.assign(dummy(30, 0), { rank: 'actBoss' as const });
    const beside = dummy(30, 30);
    castOnce(castWorld('paladin', [boss, beside]), build({ zeal: 2 }), 'zeal', 1);
    expect([boss.hits.length, beside.hits.length]).toEqual([5, 0]);
  });
});
