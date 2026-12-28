// HOR-2581: the Paladin's skill modifiers do what their text says, from the review of every option against it: his
// auras' options on his own auras alone (never the mercenary's), each taking effect as it's changed mid-run, and the
// slain, the blocks and the blows on him each answered once.
import { describe, expect, test } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, SKILLS, type Dummy } from './castWorld.ts';
import { asBlow, heroResistance, physicalPool, takeHit } from '../src/game/combat.ts';
import { struckBy } from '../src/game/deathCause.ts';
import { minionsOf } from '../src/game/minions.ts';
import { PASSIVES, syncPassives } from '../src/game/upgrades.ts';
import { addAuraSource } from '../src/game/classes/paladin.ts';
import type { Enemy, HostileMissile, World } from '../src/game/types.ts';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** A Paladin's world with `enemies`, his auras at their levels, and `mods` on. */
function paladinWorld(enemies: Enemy[], auras: Partial<Record<keyof typeof PASSIVES, number>> = {}, mods: Record<string, string> = {}) {
  const world = castWorld('paladin', enemies);
  Object.assign(world.player, { life: 1000, maxLife: 1000 });
  for (const [id, level] of Object.entries(auras)) PASSIVES[id as keyof typeof PASSIVES].apply(world.player, level!, 0);
  world.player.skillMods = mods;
  return world;
}

/** Runs his upkeep (auras, options) for `seconds` with no skill to cast. */
const run = (world: World, seconds: number, everyFrame?: (world: World) => boolean | void) => castFor(world, build({}), seconds, everyFrame);

/** A monster that walks, as Conversion turns. */
const walker = (x: number, y: number) => Object.assign(dummy(x, y), { speed: 80, maxLife: 200 });

describe("Holy Freeze's options (HOR-2581)", () => {
  test('Glacier: his own aura slows none between its novas', () => {
    const slowed = (mods: Record<string, string>) => {
      const e = dummy(60, 0);
      run(paladinWorld([e], { holyFreeze: 3 }, mods), 0.1);
      return e.chilledFor;
    };
    expect(slowed({})).toBeGreaterThan(0);
    expect(slowed({ holyFreeze: 'glacier' })).toBe(0);
  });

  test('Deep Freeze: the slow reaches half as far, as its pulse does', () => {
    // D2's reach (HOR-5220): level 3 is D2's 12, 6 + 11 subtiles, 385, so 250 is past half of it.
    const slowed = (mods: Record<string, string>) => {
      const e = dummy(250, 0);
      run(paladinWorld([e], { holyFreeze: 3 }, mods), 0.1);
      return e.chilledFor;
    };
    expect(slowed({})).toBeGreaterThan(0);
    expect(slowed({ holyFreeze: 'deepFreeze' })).toBe(0);
  });

  test("Glacier and Thunderhead pace his own aura, never the mercenary's", () => {
    // A monster by the mercenary, far from him: the mercenary's Holy Freeze pulses on it once a second.
    const pulses = (id: 'holyFreeze' | 'holyShock', mod: string) => {
      const e = dummy(1000, 0);
      const world = paladinWorld([e], { [id]: 1 }, { [id]: mod });
      addAuraSource(world, { centre: { x: 1000, y: 0 }, id, level: 1 });
      run(world, 3.2);
      return e.hits.length;
    };
    expect(pulses('holyFreeze', 'glacier')).toBeGreaterThanOrEqual(3);
    expect(pulses('holyShock', 'thunderhead')).toBeGreaterThanOrEqual(3);
  });
});

describe("the auras' options are his own aura's (HOR-2581)", () => {
  test("a Might the mercenary lifts him with takes none of his option; his own does", () => {
    const might = (mod: string | null, own: number) => {
      const world = paladinWorld([], {}, mod ? { might: mod } : {});
      const { player } = world;
      syncPassives(player, own ? { might: own } : {});
      addAuraSource(world, { centre: { x: 30, y: 0 }, id: 'might', level: 3 });
      syncPassives(player, own ? { might: own } : {});
      run(world, 0.1);
      return player.mastery.physical;
    };
    // The mercenary's Might 3 above his 1: his Rally waits.
    expect(might('rally', 1)).toBeCloseTo(might(null, 1), 6);
    // His own Might 4 above the mercenary's: his Rally takes its share off it.
    expect(might('rally', 4)).toBeLessThan(might(null, 4) - 1e-6);
  });

  test("Concentration's option reaches Blessed Hammer, and its kills are counted however they fall", () => {
    const hammer = (world: World) => SKILLS.blessedHammer.damage!(world, 1)!.min;
    const plain = paladinWorld([], { concentration: 3 });
    run(plain, 0.1);
    const steadfast = paladinWorld([], { concentration: 3 }, { concentration: 'steadfast' });
    run(steadfast, 0.1);
    expect(hammer(steadfast)).toBeLessThan(hammer(plain));
    // Bloodrush: a monster near him slain after his count (the mercenary's kill, say) and gone from the field by the
    // next is still counted.
    const e = dummy(60, 0);
    const world = paladinWorld([e], { concentration: 3 }, { concentration: 'bloodrush' });
    run(world, 0.1);
    const before = hammer(world);
    Object.assign(e, { dead: true, life: 0 });
    world.enemies = [];
    run(world, 0.1);
    expect(hammer(world)).toBeGreaterThan(before);
  });

  test("Steadfast: nothing chills him, a monster's Holy Freeze neither, and it's undone as it's turned off", () => {
    const world = paladinWorld([], { concentration: 1 }, { concentration: 'steadfast' });
    run(world, 0.05);
    const af = world.afflictions;
    Object.assign(af, { holyFreeze: 30, holyFreezeLeft: 1, chill: 2, frozen: 1 });
    run(world, 0.05);
    expect([af.holyFreezeLeft, af.chill, af.frozen]).toEqual([0, 0, 0]);
    expect(world.player.cannotBeFrozen).toBe(1);
    world.player.skillMods = {};
    run(world, 0.05);
    expect(world.player.cannotBeFrozen ?? 0).toBe(0);
  });
});

describe('Rally on his converted (HOR-2581)', () => {
  test("Vigor's and Might's Rally hasten and lift his converted while on, and stop once off", () => {
    const world = paladinWorld([walker(60, 0)], { vigor: 3, might: 3 }, { vigor: 'rally', might: 'rally' });
    castOnce(world, build({ conversion: 1 }), 'conversion', 0.2);
    const [m] = minionsOf(world, 'conversion');
    expect(m).toBeDefined();
    const rallied = { speed: m.speed, damage: m.damage };
    world.player.skillMods = {};
    run(world, 0.1);
    expect(m.speed).toBeLessThan(rallied.speed);
    expect(m.damage).toBeLessThan(rallied.damage);
    world.player.skillMods = { vigor: 'rally', might: 'rally' };
    run(world, 0.1);
    expect(m.speed).toBeCloseTo(rallied.speed, 6);
    expect(m.damage).toBeCloseTo(rallied.damage, 6);
  });
});

describe('Conversion and Prayer for his converted (HOR-3516)', () => {
  test('Fealty converts one champion beside the others up to the cap, never a second champion', () => {
    const champion = (x: number) => Object.assign(walker(x, 0), { rank: 'champion' });
    const converted = (mods: Record<string, string>) => {
      const world = paladinWorld([champion(60), champion(-60), walker(0, 60), walker(0, -60)], {}, mods);
      // Conversion 6: up to 3 at once, each for 13 s.
      castFor(world, build({ conversion: 6 }), 20, (w) => minionsOf(w, 'conversion').length >= 3);
      return world.enemies.filter((e) => e.dead).map((e) => e.rank);
    };
    expect(converted({ conversion: 'fealty' }).sort()).toEqual(['champion', 'normal', 'normal']);
    // Without it, no champion turns.
    expect(converted({})).toEqual(['normal', 'normal']);
  });

  test('Benediction heals each converted monster 4% of its life a second, and him 10% less', () => {
    const regen = (mods: Record<string, string>, prayer = 3) => {
      const world = paladinWorld([], prayer ? { prayer } : {}, mods);
      run(world, 0.1);
      return world.player.regen;
    };
    const none = regen({}, 0);
    expect(regen({ prayer: 'benediction' }) - none).toBeCloseTo(0.9 * (regen({}) - none), 6);
    const mended = (mods: Record<string, string>) => {
      const e = walker(60, 0);
      e.life = 100;
      const world = paladinWorld([e], { prayer: 3 }, mods);
      castOnce(world, build({ conversion: 1 }), 'conversion', 0.2);
      const [m] = minionsOf(world, 'conversion');
      const before = m.life;
      run(world, 1);
      return m.life - before;
    };
    // Its life 200 of 400 (a converted monster has twice its own): 4% of 400 a second.
    expect(mended({ prayer: 'benediction' })).toBeCloseTo(16, 0);
    expect(mended({})).toBe(0);
  });
});

describe("Holy Shield's options (HOR-2581)", () => {
  /** An arrow on him now, as a missile his shield blocks is, shot by `shooter`. */
  const arrow = (shooter: Enemy) => ({ name: 'arrow', x: 0, y: 0, vx: 0, vy: 0, radius: 4, damage: 10, magic: false, dead: false, shooter, owner: shooter }) as unknown as HostileMissile;

  test("Ward: a missile it blocks flies back at its shooter; a melee blow's block smites the striker", () => {
    const near = dummy(30, 0);
    const archer = Object.assign(dummy(300, 0), { type: { ...dummy(0, 0).type, ranged: [{ missile: 'arrow' }] } }) as Dummy;
    const world = paladinWorld([near, archer], {}, { holyShield: 'ward' });
    castOnce(world, build({ holyShield: 1 }), 'holyShield', 0.1);
    // A melee block: the archer, far off, isn't touched.
    world.player.onBlock!(world);
    run(world, 1);
    expect(near.hits.length).toBe(1);
    expect(archer.hits.length).toBe(0);
    // A missile block: it flies back at the archer.
    world.hostiles.push(arrow(archer));
    world.player.onBlock!(world);
    run(world, 1);
    expect(near.hits.length).toBe(1);
    expect(archer.hits.length).toBe(1);
  });

  test("Retribution's block cost follows the option on now, and waits while Exile holds his shield", () => {
    const world = paladinWorld([dummy(60, 0)]);
    castOnce(world, build({ holyShield: 1 }), 'holyShield', 0.1);
    const whole = world.player.skillBlock!;
    world.player.skillMods = { holyShield: 'retribution' };
    run(world, 0.05);
    expect(world.player.skillBlock).toBeCloseTo((whole * 2) / 3, 6);
    const exiled = paladinWorld([dummy(60, 0)], {}, { holyShield: 'retribution' });
    castOnce(exiled, build({ exile: 1 }), 'exile', 0.1);
    expect(exiled.player.skillBlock).toBe(35);
  });
});

describe('the blows on him (HOR-2581)', () => {
  test("Spite gives a missile's blow back at half of what Thorns gives a melee blow", () => {
    const shooter = dummy(300, 0);
    const striker = dummy(30, 0);
    const world = paladinWorld([shooter, striker], { thorns: 3 }, { thorns: 'spite' });
    // What he takes off a blow, and what he adds to his own: Thorns gives back the blow as it came, at his power.
    world.player.damageReduced = 20;
    world.player.mastery.physical += 0.5;
    run(world, 0.05);
    struckBy(shooter);
    asBlow('missile', () => takeHit(world, 100));
    world.player.onMeleeHit!(world, striker, 100);
    expect(shooter.hits).toHaveLength(1);
    expect(shooter.hits[0]).toBeCloseTo(striker.hits[0] / 2, 6);
  });

  test("Rebuke knocks a melee striker back once a blow, whatever its parts, and a shooter not at all", () => {
    const e = dummy(30, 0);
    const world = paladinWorld([e], { defiance: 3 }, { defiance: 'rebuke' });
    run(world, 0.05);
    struckBy(e);
    asBlow('melee', () => {
      takeHit(world, 50);
      takeHit(world, 20, false, 'fire');
    });
    expect(e.x).toBeCloseTo(60, 6);
    struckBy(e);
    asBlow('missile', () => takeHit(world, 50));
    expect(e.x).toBeCloseTo(60, 6);
  });
});

describe("Zeal's Focus (HOR-2581)", () => {
  test('holds its mark until it falls or leaves reach, though another as tough comes nearer', () => {
    // b steps nearer than a after the first blow: one cast's blows all stay on a.
    const a = dummy(30, 0);
    const b = dummy(40, 0);
    const world = paladinWorld([a, b], {}, { zeal: 'focus' });
    let stepped = false;
    castFor(world, build({ zeal: 8 }), 0.4, () => {
      if (a.hits.length && !stepped) {
        stepped = true;
        b.x = 20;
      }
    });
    expect(stepped).toBe(true);
    expect(a.hits.length).toBeGreaterThan(1);
    expect(sum(b.hits)).toBe(0);
  });
});

describe("Fanaticism's Duel (HOR-2990)", () => {
  /** What Fanaticism 3 adds to his physical damage with `mod` on, a champion by him or not. */
  const fanatic = (mod: string | null, nearElite: boolean) => {
    const e = Object.assign(dummy(60, 0), nearElite ? { rank: 'champion' as const } : {});
    const bare = paladinWorld([e]);
    run(bare, 0.1);
    const world = paladinWorld([e], { fanaticism: 3 }, mod ? { fanaticism: mod } : {});
    run(world, 0.1);
    return world.player.mastery.physical - bare.player.mastery.physical;
  };

  test("a trade like Might's: 40% stronger near an elite, 40% weaker otherwise, never only a loss", () => {
    const plainNear = fanatic(null, true);
    const plainAlone = fanatic(null, false);
    expect(plainNear).toBeGreaterThan(0);
    expect(fanatic('duel', true) / plainNear).toBeCloseTo(1.4, 5);
    expect(fanatic('duel', false) / plainAlone).toBeCloseTo(0.6, 5);
  });
});

describe("Charge's Trail (HOR-3482)", () => {
  /** The most one fire on the path of a charge at `level` burns for in a tick. */
  const burn = (level: number) => {
    const world = paladinWorld([dummy(150, 0)], {}, { charge: 'trail' });
    let most = 0;
    castFor(world, build({ charge: level }), 1, (w) => {
      for (const z of w.zones) if (z.element === 'fire') most = Math.max(most, z.damage);
    });
    return most;
  };

  test("burns at the charge's own level, not level 1's", () => {
    // Charge's hit by D2's recipe (HOR-6337): +100% and +25% a point at its D2 level, +150% at level 1 (D2's 3rd point)
    // and +575% at 8 (its 20th), in his one sum with his pool.
    expect(burn(1)).toBeGreaterThan(0);
    const pool = physicalPool(paladinWorld([], {}, {}).player);
    expect(burn(8) / burn(1)).toBeCloseTo((pool + 5.75) / (pool + 1.5), 6);
  });
});

describe("Holy Bolt's Lance (HOR-3496)", () => {
  test("finds its hits within its own radius, 1.5 times the plain bolt's", () => {
    // A champion straight ahead, the Lance's mark, and a monster beside its path whose edge is 10 px from it: past the
    // plain bolt's 8, within the Lance's 12.
    const mark = Object.assign(dummy(240, 0), { rank: 'champion' as const });
    const beside = dummy(120, 24);
    castOnce(paladinWorld([mark, beside], {}, { holyBolt: 'lance' }), build({ holyBolt: 1 }), 'holyBolt', 2);
    expect(beside.hits.length).toBeGreaterThan(0);
  });
});

describe("the resist auras' Absorb (HOR-3484)", () => {
  /** A 100 fire hit on him in Hell (and Terror), at Hell's -100, with 45% from gear and Resist Fire 5 under `mod`. */
  const fireHit = (mod: string | null) => {
    const world = paladinWorld([], { resistFire: 5 }, mod ? { resistFire: mod } : {});
    world.difficulty = 'hell';
    const { player } = world;
    player.resist!.fire! += 45;
    run(world, 0.05);
    player.life = 500;
    takeHit(world, 100, false, 'fire');
    return { resist: heroResistance(player, 'fire', -100), lost: 500 - player.life };
  };

  test("gives up Retort's 20 points, not half the aura, and heals a tenth of what lands", () => {
    const plain = fireHit(null);
    const absorb = fireHit('absorb');
    const retort = fireHit('retort');
    // 45 + 131 - 100: 76, under Resist Fire 5's cap of 95. Half the aura left 10.5, and 3.4 times the fire.
    expect(plain.resist).toBe(76);
    expect(absorb.resist).toBe(56);
    expect(absorb.resist).toBe(retort.resist);
    expect(absorb.lost).toBeCloseTo(retort.lost * 0.9, 6);
    expect(absorb.lost / plain.lost).toBeLessThan(1.7);
  });
});

describe("Salvation's Last Stand (HOR-3483)", () => {
  /** His fire resistance with Salvation 5 under `mod`, at `life` of 1000. */
  const fire = (mod: string | null, life: number) => {
    const world = paladinWorld([], { salvation: 5 }, mod ? { salvation: mod } : {});
    world.player.life = life;
    run(world, 0.05);
    return world.player.resist?.fire ?? 0;
  };

  test('costs nothing above 40% life, as its Absorb costs nothing, and gives 50% more below', () => {
    // Salvation 5: +108%.
    expect(fire('lastStand', 800)).toBeCloseTo(fire(null, 800), 6);
    expect(fire('lastStand', 300) - fire(null, 300)).toBeCloseTo(54, 6);
  });
});
