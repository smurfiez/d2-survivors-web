// HOR-2581: the Assassin's skill modifier options doing what their text says (classes/assassin.ts `option` reads),
// from the option review: shadows that follow a change of option, the Master's bursts free of the charge skills'
// options, traps whose Overload and Pyre go off however they fall, Blade Fury's Return coming back through a pack,
// Snare's chill held, Sticky's burst where its mark fell, and a finisher letting charges go as their own skill's.
import { drawFrom } from './random.ts';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, slain, type Dummy } from './castWorld.ts';
import { minionsOf } from '../src/game/minions.ts';
import type { World } from '../src/game/types.ts';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** An Assassin's world with `mods` turned on. */
function world(pack: Dummy[], mods: Record<string, string> = {}) {
  const w = castWorld('assassin', pack);
  w.player.skillMods = { ...mods };
  return w;
}

describe("the Assassin's options (HOR-2581)", () => {
  test('a shadow raised under one option goes as the option changes, and Legion\'s count follows it', () => {
    const w = world([dummy(600, 0)], { shadowWarrior: 'legion' });
    castFor(w, build({ shadowWarrior: 5 }), 7);
    expect(minionsOf(w, 'shadow').map((m) => m.def.mod)).toEqual(['legion', 'legion']);
    w.player.skillMods = {};
    castFor(w, build({ shadowWarrior: 5 }), 0.1);
    expect(minionsOf(w, 'shadow').map((m) => m.def.mod)).toEqual([null]);
    w.player.skillMods = { shadowWarrior: 'stalker' };
    castFor(w, build({ shadowWarrior: 5 }), 0.1);
    const [stalker] = minionsOf(w, 'shadow');
    expect(stalker.def.mod).toBe('stalker');
    expect(stalker.def.pick).toBeDefined();
  });

  test("Stalker hunts the toughest it can hurt, past a boss immune to its blows", () => {
    const boss = Object.assign(dummy(200, 0), { rank: 'boss' as const, resists: { physical: 100 } });
    const champion = Object.assign(dummy(250, 0), { rank: 'champion' as const });
    const w = world([boss, champion], { shadowWarrior: 'stalker' });
    castFor(w, build({ shadowWarrior: 5 }), 0.1);
    const [m] = minionsOf(w, 'shadow');
    expect(m.def.pick!(w, m)).toBe(champion);
  });

  test("the Master's Martyr bursts are hers, whatever Fists of Fire's option", () => {
    // Immune to her blows, so she never strikes it: only her bursts as she's slain reach it.
    const burst = (mods: Record<string, string>) => {
      const e = Object.assign(dummy(-40, 50), { resists: { physical: 100 } });
      const w = world([e], { shadowMaster: 'martyr', ...mods });
      castFor(w, build({ shadowMaster: 1 }), 0.1);
      const [m] = minionsOf(w, 'shadow');
      m.life = 0;
      castFor(w, build({}), 3);
      return sum(e.hits);
    };
    const plain = burst({});
    expect(plain).toBeGreaterThan(0);
    expect(burst({ fistsOfFire: 'embers' })).toBeCloseTo(plain, 5);
    expect(burst({ clawsOfThunder: 'thunderclap', bladesOfIce: 'deepCold' })).toBeCloseTo(plain, 5);
  });

  test("Pyre's nova is worth 60% of its bolts, with the synergies the cast had", () => {
    const e = dummy(120, 0);
    const w = world([e], { deathSentry: 'pyre' });
    castOnce(w, build({ deathSentry: 1, lightningSentry: 1 }), 'deathSentry', 8);
    expect(e.hits).toHaveLength(5);
    expect(e.hits[4]).toBeCloseTo(e.hits[0] * 0.6, 5);
  });

  test("Lightning Sentry's Overload goes off as the trap falls behind her, not only at its last shot", () => {
    const e = dummy(120, 0);
    const w = world([e], { lightningSentry: 'overload' });
    castFor(w, build({ lightningSentry: 1 }), 4, (at: World) => {
      // After its first shots she runs on past its leash.
      if (at.time > 2) at.player.x = 2000;
    });
    expect(e.hits.length).toBeGreaterThan(1);
    expect(e.hits.at(-1)).toBeCloseTo(e.hits[0] * 0.3, 5);
  });

  test("Blade Fury's Return blades come back through a pack they've cut through", () => {
    const pack = () => Array.from({ length: 8 }, (_, i) => dummy(50 + i * 12, -10, 10));
    const hits = (mods: Record<string, string>) => {
      const p = pack();
      castOnce(world(p, mods), build({ bladeFury: 1 }), 'bladeFury', 2);
      return p.reduce((n, e) => n + e.hits.length, 0);
    };
    // Six blades, through every monster both ways (HOR-8664: Lacerator's Return).
    expect(hits({ bladeFury: 'return' })).toBeGreaterThan(4 * 4);
  });

  test("Snare chills a monster for as long as it stands in the web", () => {
    const e = dummy(120, 0);
    const w = world([e], { shockField: 'snare' });
    castFor(w, build({ shockField: 1 }), 1.5);
    expect(e.chilledFor).toBeGreaterThan(0);
    e.chilledFor = 0;
    castFor(w, build({}), 0.5);
    expect(e.chilledFor).toBeGreaterThan(0);
  });

  test("Sticky bursts where its mark was when it's slain under the fuse", () => {
    const mark = Object.assign(dummy(120, 0), { rank: 'champion' as const });
    const beside = dummy(150, 0);
    const w = world([mark, beside], { fireTrauma: 'sticky' });
    castFor(w, build({ fireTrauma: 1 }), 1.5, (at: World) => {
      if (at.time > 0.6) mark.dead = true;
    });
    expect(beside.hits.length).toBeGreaterThan(0);
  });

  test("a finisher lets a charge go as its own skill's, with the finisher's option nowhere in it", () => {
    // Fire immune: Ember Heel's half fire would lose half the cold release it took for its own.
    const release = (mods: Record<string, string>) => {
      const e = Object.assign(dummy(40, 0), { resists: { fire: 100 } });
      const w = world([e], mods);
      castOnce(w, build({ bladesOfIce: 1 }), 'bladesOfIce', 1);
      castOnce(w, build({ dragonTalon: 1 }), 'dragonTalon', 2);
      return e.hits.at(-1)!;
    };
    expect(release({ dragonTalon: 'emberHeel' })).toBeCloseTo(release({}), 5);
  });

  test("Thunderclap's release deals the same on every finisher that lets kept charges go, not twice the last (HOR-9417)", () => {
    // Mosaic's keep at 100%: the three charges stay up, and each finisher lets the same release go again. Thunderclap
    // doubled the release's own damage each time it went, so the finishers between two casts of it went 2, 4, 8... times.
    const e = dummy(40, 0);
    const w = world([e], { clawsOfThunder: 'thunderclap' });
    w.player.chargeKeep = 100;
    castFor(w, build({ clawsOfThunder: 5 }), 3);
    const most: number[] = [];
    for (let i = 0; i < 4; i++) {
      // Dragon Talon's kicks knock the dummy back: in reach again for the next.
      Object.assign(e, { x: 40, y: 0 });
      const from = e.hits.length;
      castOnce(w, build({ dragonTalon: 1 }), 'dragonTalon', 1.5);
      most.push(Math.max(...e.hits.slice(from)));
    }
    for (const m of most.slice(1)) expect(m).toBeCloseTo(most[0], 5);
  });
});

describe('the under-picked options made a fair choice (HOR-3518)', () => {
  test('Quick Drain drains every third blow, each drain as hard and healing as much as the plain fourth blow', () => {
    // The drains are the hits unlike her claw blows (the first hit); what she heals, over how many drains.
    const drains = (mods: Record<string, string>) => {
      const e = dummy(40, 0);
      const w = world([e], mods);
      Object.assign(w.player, { life: 1, maxLife: 1e6 });
      castFor(w, build({ cobraStrike: 8 }), 6);
      const drained = e.hits.filter((h) => Math.abs(h - e.hits[0]) > 1e-6);
      // The claw blows between one drain and the next, whole cycles alone: the window can end in the middle of one.
      const at = e.hits.flatMap((h, i) => (Math.abs(h - e.hits[0]) > 1e-6 ? [i] : []));
      return { drained, gaps: new Set(at.slice(1).map((i, k) => i - at[k] - 1)), healed: (w.player.life - 1) / drained.length };
    };
    const plain = drains({});
    const quick = drains({ cobraStrike: 'quickDrain' });
    expect(quick.drained[0]).toBeCloseTo(plain.drained[0], 5);
    expect(quick.healed).toBeCloseTo(plain.healed, 0);
    expect([...quick.gaps]).toEqual([3]);
    expect([...plain.gaps]).toEqual([4]);
  });

  test("Embers' fourth blow sets the ground burning under its target", () => {
    const e = dummy(40, 0);
    const w = world([e], { fistsOfFire: 'embers' });
    let burning = false;
    castFor(w, build({ fistsOfFire: 8 }), 4, (at) => {
      burning ||= at.zones.some((z) => !z.dead && Math.hypot(z.x - e.x, z.y - e.y) < 1);
    });
    expect(burning).toBe(true);
  });

  test("Rebirth let go by a finisher with one charge up deals more than the plain skill's, not about half", () => {
    // One Phoenix Strike blow, then Dragon Talon's kick lets its charge go: the plain skill's meteor came with the blow
    // and again with the release, Rebirth's both with the release.
    const dealt = (mods: Record<string, string>) => {
      const e = dummy(40, 0);
      const w = world([e], mods);
      castOnce(w, build({ royalStrike: 1, dragonTalon: 1 }), 'royalStrike', 0.5);
      castOnce(w, build({ royalStrike: 1, dragonTalon: 1 }), 'dragonTalon', 4);
      return sum(e.hits);
    };
    const plain = dealt({});
    const rebirth = dealt({ royalStrike: 'rebirth' });
    expect(rebirth).toBeGreaterThan(plain);
    expect(rebirth).toBeLessThan(plain * 1.1);
  });

  test("the Master's Martyr keeps all its life, the Warrior's still 30% less", () => {
    const life = (skill: 'shadowMaster' | 'shadowWarrior', mods: Record<string, string>) => {
      const w = world([dummy(600, 0)], mods);
      castFor(w, build({ [skill]: skill === 'shadowMaster' ? 1 : 5 }), 0.1);
      return minionsOf(w, 'shadow')[0].maxLife;
    };
    expect(life('shadowMaster', { shadowMaster: 'martyr' })).toBeCloseTo(life('shadowMaster', {}), 5);
    expect(life('shadowWarrior', { shadowWarrior: 'martyr' })).toBeCloseTo(life('shadowWarrior', {}) * 0.7, 5);
  });

  test('Pyre blows up as many corpses as the plain Death Sentry: four with its shots, the fifth as it ends', () => {
    // A fresh body at the monster every half second; a corpse blast is the hit far over a bolt's.
    const blasts = (mods: Record<string, string>) => {
      const e = dummy(120, 0);
      const w = world([e], mods);
      w.enemies.push(slain(e.x, e.y, 1e6));
      castOnce(w, build({ deathSentry: 1 }), 'deathSentry', 0.5);
      for (let t = 0; t < 8; t += 0.5) {
        w.enemies.push(slain(e.x, e.y, 1e6));
        castOnce(w, build({}), 'deathSentry', 0.5);
      }
      const bolt = Math.min(...e.hits);
      return e.hits.filter((h) => h > bolt * 5).length;
    };
    expect(blasts({})).toBe(5);
    expect(blasts({ deathSentry: 'pyre' })).toBe(5);
  });
});

describe("Shock Web's Creeping (HOR-3488)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * The share of a web's life it spends on a monster, Creeping webs on a pack of 6 walking across her at 25 a second:
   * the frames each web has a monster standing in it, of all its frames.
   */
  const onPack = () => {
    let seed = 7;
    drawFrom(Math.random).mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
    const pack = [0, 1, 2, 3, 4, 5].map((i) => dummy(150 + (i % 2) * 24, -60 + Math.floor(i / 2) * 24));
    const w = world(pack, { shockField: 'creeping' });
    let on = 0;
    let all = 0;
    castFor(w, build({ shockField: 8 }), 6, () => {
      for (const e of pack) e.y += 25 / 60;
      for (const z of w.zones) {
        if (z.dead) continue;
        all++;
        if (pack.some((e) => Math.hypot(e.x - z.x, e.y - z.y) <= z.radius + e.radius)) on++;
      }
    });
    return on / all;
  };

  test("a web follows the pack as it walks, on a monster nearly all its life", () => {
    expect(onPack()).toBeGreaterThan(0.9);
  });
});
