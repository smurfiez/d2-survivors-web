// What a monster missile does as it reaches her (monsterMissiles.ts strikeWith), D2 1.14d's way:
// - HOR-1507: missiles.txt's NextHit missiles put JUSTHIT on her for NextDelay frames, and no NextHit missile strikes her
//   meanwhile. Besides the rings (HOR-1449), the game fires four more: baal inferno (4), chainlightning (4), death mauler
//   (10) and viper_firecloud (4). Charged bolts have no NextHit.
// - HOR-1555: a shield blocks only a missile with physical damage (D2MOO MissMode.cpp: bBlock = dwPhysDamage != 0): a
//   bolt of pure lightning, a cold shard or a Bone Spirit's magic always reaches her.
import { drawFrom } from './random.ts';
import { Container, Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { castWorld } from './castWorld.ts';
import { RIFT_BOLTS, RIFT_EVERY } from '../src/game/enemies.ts';
import { fireMissile, NEXT_HIT, updateHostileMissiles } from '../src/game/monsterMissiles.ts';
import type { World } from '../src/game/types.ts';

afterEach(() => vi.restoreAllMocks());

/** A Sorceress of 1e7 life, the missiles' info a placeholder's: `name` 'bonespirit' a magic one, as a Bone Spirit's is. */
function world(): World {
  const w = castWorld('sorceress', []);
  w.player.maxLife = w.player.life = 1e7;
  return Object.assign(w, {
    difficulty: 'normal',
    time: 10,
    layer: new Container(),
    monsters: {
      anims: () => null,
      hold() {},
      missileInfo: (name: string) => ({ name, velocity: 12, range: 30, pages: [], element: name === 'monbonespirit' ? 'mag' : 'ltng', srcDamage: 0 }),
    },
    art: { ...w.art, enemies: new Proxy({}, { get: () => Texture.EMPTY }), anims: {}, standIns() {} },
  }) as unknown as World;
}

/** Fires `count` of missile `name` onto her at once (`damage` physical, `lightning` more) and lands them: her life lost. */
function volley(w: World, name: string, count: number, damage: number, lightning = 0) {
  const before = w.player.life;
  for (let i = 0; i < count; i++) {
    fireMissile(w, name, w.player.x, w.player.y, 0, damage, lightning ? { type: 'ltng', damage: lightning, duration: 0 } : null);
  }
  for (const m of w.hostiles) m.vx = m.vy = 0;
  updateHostileMissiles(w, 1 / 60);
  w.hostiles.length = 0;
  return before - w.player.life;
}

describe("D2's NextHit missiles strike her once in their NextDelay (HOR-1507)", () => {
  test("missiles.txt 1.14d's NextDelay for the four the game fires besides the rings", () => {
    expect(NEXT_HIT['baal inferno']).toBe(4);
    expect(NEXT_HIT.chainlightning).toBe(4);
    expect(NEXT_HIT['death mauler']).toBe(10);
    expect(NEXT_HIT.viper_firecloud).toBe(4);
  });

  for (const name of ['baal inferno', 'chainlightning', 'death mauler', 'viper_firecloud']) {
    test(`${name}: three reaching her in one frame strike as one; a charged bolt's three strike as three`, () => {
      const one = volley(world(), name, 1, 100);
      expect(one).toBeGreaterThan(0);
      expect(volley(world(), name, 3, 100)).toBeCloseTo(one, 6);
      expect(volley(world(), 'chargedbolt', 3, 100)).toBeCloseTo(3 * volley(world(), 'chargedbolt', 1, 100), 6);
    });
  }

  test('past its NextDelay the next one strikes her again', () => {
    const w = world();
    const first = volley(w, 'death mauler', 1, 100);
    w.time += 5 / 25;
    expect(volley(w, 'death mauler', 1, 100)).toBe(0);
    w.time += 6 / 25;
    expect(volley(w, 'death mauler', 1, 100)).toBeCloseTo(first, 6);
  });
});

describe('a shield blocks only a missile with physical damage (HOR-1555)', () => {
  /** A hero who always blocks: a shield's 75% at her standing still, the roll 0. */
  function blocker() {
    const w = world();
    Object.assign(w.player, { block: 75, dexterity: 1000, level: 1, stillFor: 1 });
    drawFrom(Math.random).mockReturnValue(0);
    return w;
  }

  test("an arrow's physical blow is blocked whole, its lightning with it", () => {
    expect(volley(blocker(), 'arrow', 1, 100, 50)).toBe(0);
  });

  test("a bolt of pure lightning, with no physical damage, reaches her", () => {
    expect(volley(blocker(), 'chargedbolt', 1, 0, 50)).toBeGreaterThan(0);
  });

  test("a Bone Spirit's magic reaches her", () => {
    expect(volley(blocker(), 'monbonespirit', 1, 100)).toBeGreaterThan(0);
  });
});

describe("Baal's Mana Rift at D2's frames (HOR-1507, HOR-1555)", () => {
  test("skills.txt Baal Inferno's 20 frames, a bolt every 2: standing in the stream, every other one of the 10 strikes her", () => {
    expect(RIFT_BOLTS).toBe(10);
    expect(RIFT_EVERY).toBeCloseTo(2 / 25, 9);
    const one = volley(world(), 'baal inferno', 1, 100);
    const w = world();
    let taken = 0;
    for (let i = 0; i < RIFT_BOLTS; i++) {
      taken += volley(w, 'baal inferno', 1, 100);
      w.time += RIFT_EVERY;
    }
    expect(taken).toBeCloseTo(5 * one, 6);
  });

  test('its bolts fired as magic: a shield never blocks them', () => {
    const w = world();
    Object.assign(w.player, { block: 75, dexterity: 1000, level: 1, stillFor: 1 });
    drawFrom(Math.random).mockReturnValue(0);
    const before = w.player.life;
    fireMissile(w, 'baal inferno', w.player.x, w.player.y, 0, 100, null, { magic: true });
    for (const m of w.hostiles) m.vx = m.vy = 0;
    updateHostileMissiles(w, 1 / 60);
    expect(before - w.player.life).toBeGreaterThan(0);
  });
});

describe('a missile she avoids does nothing to her, its poison, chill and curse with it (HOR-2833)', () => {
  /** Lands one arrow with `damage` physical and `effect` on a hero whose avoid answers `avoids` (counting its asks). */
  function shot(damage: number, effect: Parameters<typeof fireMissile>[6], avoids: boolean, mods: string[] = []) {
    const w = world();
    let asks = 0;
    w.player.avoidHit = () => {
      asks++;
      return avoids;
    };
    const before = w.player.life;
    fireMissile(w, 'arrow', w.player.x, w.player.y, 0, damage, effect, { mods });
    for (const m of w.hostiles) m.vx = m.vy = 0;
    updateHostileMissiles(w, 1 / 60);
    return { w, lost: before - w.player.life, asks };
  }

  test('an avoided poison arrow neither hurts nor poisons her; one that lands does both', () => {
    const missed = shot(100, { type: 'pois', damage: 20, duration: 4 }, true);
    expect(missed.lost).toBe(0);
    expect(missed.w.afflictions.poison.left).toBe(0);
    const hit = shot(100, { type: 'pois', damage: 20, duration: 4 }, false);
    expect(hit.lost).toBeGreaterThan(0);
    expect(hit.w.afflictions.poison.left).toBeGreaterThan(0);
  });

  test("an avoided cold shot doesn't chill her; a Cursed unique's avoided arrow doesn't curse her", () => {
    expect(shot(0, { type: 'cold', damage: 30, duration: 2 }, true).w.afflictions.chill).toBe(0);
    expect(shot(0, { type: 'cold', damage: 30, duration: 2 }, false).w.afflictions.chill).toBeGreaterThan(0);
    expect(shot(100, null, true, ['curse']).w.afflictions.amplify).toBe(0);
    expect(shot(100, null, false, ['curse']).w.afflictions.amplify).toBeGreaterThan(0);
  });

  test('a poison with no blow of its own asks her avoid once; a blow and its lightning still ask twice (kept)', () => {
    const poison = shot(0, { type: 'pois', damage: 20, duration: 4 }, true);
    expect(poison.asks).toBe(1);
    expect(poison.w.afflictions.poison.left).toBe(0);
    expect(shot(100, { type: 'ltng', damage: 50, duration: 0 }, false).asks).toBe(2);
  });
});
