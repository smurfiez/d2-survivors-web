// HOR-1691: the Paladin's auras from a source other than his own passives, centred on any unit (the Desert Mercenary's,
// HOR-179 §6.3), and gear's auras as a source centred on the hero. One that lifts her does while she stands within its
// D2 radius (skills.txt aurarangecalc ln12: Defiance 16 subtiles +2 a level); one that strikes strikes round its
// centre; and none stacks on itself: her own, her gear's and another source's, the highest level counts.
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { afterEach, describe, expect, test } from 'vitest';
import { addAuraSource, defianceDefense, liftRadius, removeAuraSource, wearAuras, type AuraSource } from '../src/game/classes/paladin.ts';
import { describeStats, statMods, useItemStats } from '../src/game/itemStats.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { Learned } from '../src/game/skills.ts';
import type { World } from '../src/game/types.ts';
import { ITEM_STATS, SKILL } from './fixtures.ts';

/** Plays `world` for `seconds` with `passives` learned, syncing them every frame as the run does (Game.ts). */
function play(world: World, seconds = 0.2, passives: Learned['passives'] = {}) {
  castFor(world, build({}, passives), seconds, (w) => void syncPassives(w.player, passives));
}

/** Her skills' +% Defense, which Defiance raises (defense.ts, HOR-5089). */
const reduced = (world: World) => world.player.defensePercent ?? 0;

describe('an aura from another unit lifts the hero within its D2 radius (HOR-1691)', () => {
  test("Defiance's reach: ln12 16 subtiles +2 a D2 level, its 4 to 20 points here", () => {
    const subtile = 16 * Math.SQRT2;
    expect(liftRadius('defiance', 1) / subtile).toBeCloseTo(22, 10);
    expect(liftRadius('defiance', 5) / subtile).toBeCloseTo(54, 10);
    expect(liftRadius('fanaticism', 1) / subtile).toBeCloseTo(14, 10);
    expect(liftRadius('holyFreeze', 3)).toBe(0);
  });

  test('a Sorceress beside a level 3 Defiance has its Defense; once it walks off, she loses it', () => {
    const world = castWorld('sorceress', []);
    const bare = reduced(world);
    const merc: AuraSource = { centre: { x: liftRadius('defiance', 3) - 10, y: 0 }, id: 'defiance', level: 3 };
    addAuraSource(world, merc);
    play(world);
    expect(world.player.passiveLevels?.defiance).toBe(3);
    expect(reduced(world)).toBeCloseTo(bare + defianceDefense(3), 10);
    merc.centre.x = liftRadius('defiance', 3) + 10;
    play(world);
    expect(world.player.passiveLevels?.defiance).toBeUndefined();
    expect(reduced(world)).toBeCloseTo(bare, 10);
  });

  test('removed, its lift goes with the next frame', () => {
    const world = castWorld('druid', []);
    const bare = world.player.mastery.physical;
    const merc: AuraSource = { centre: { x: 60, y: 0 }, id: 'might', level: 2 };
    addAuraSource(world, merc);
    play(world);
    expect(world.player.mastery.physical).toBeGreaterThan(bare);
    removeAuraSource(world, merc);
    play(world);
    expect(world.player.mastery.physical).toBeCloseTo(bare, 10);
  });

  test("never stacks: the Paladin's own Defiance 4 beside another's 2 is his 4; beside a 5, the 5", () => {
    const world = castWorld('paladin', []);
    const bare = reduced(world);
    const merc: AuraSource = { centre: { x: 40, y: 0 }, id: 'defiance', level: 2 };
    addAuraSource(world, merc);
    play(world, 0.2, { defiance: 4 });
    expect(reduced(world)).toBeCloseTo(bare + defianceDefense(4), 10);
    merc.level = 5;
    play(world, 0.2, { defiance: 4 });
    expect(reduced(world)).toBeCloseTo(bare + defianceDefense(5), 10);
  });

  test("nor gear's and another source's: gear's Defiance 3 and a unit's 2 are 3, never 5", () => {
    const world = castWorld('amazon', []);
    const bare = reduced(world);
    wearAuras(world, { defiance: 3 });
    addAuraSource(world, { centre: { x: 40, y: 0 }, id: 'defiance', level: 2 });
    play(world);
    expect(reduced(world)).toBeCloseTo(bare + defianceDefense(3), 10);
  });

  test('a resist aura lifting her raises her resistance, not its maximum: she has no hard points in it', () => {
    const world = castWorld('necromancer', []);
    const max = world.player.maxResist?.fire ?? 0;
    const fire = world.player.resist?.fire ?? 0;
    addAuraSource(world, { centre: { x: 40, y: 0 }, id: 'resistFire', level: 2 });
    play(world);
    expect(world.player.resist?.fire ?? 0).toBeGreaterThan(fire);
    expect(world.player.maxResist?.fire ?? 0).toBe(max);
  });

  // HOR-3919: one at or above his own level set the maximum from his own points to 0.
  test("under another's or his gear's higher one, the Paladin keeps the maximum his own points give", () => {
    const fire = (lift: (w: World) => void, passives: Learned['passives']) => {
      const world = castWorld('paladin', []);
      lift(world);
      play(world, 0.2, passives);
      return world.player.maxResist?.fire ?? 0;
    };
    const none = () => {};
    const merc = (level: number) => (w: World) => void addAuraSource(w, { centre: { x: 40, y: 0 }, id: 'resistFire', level });
    const gear = (level: number) => (w: World) => wearAuras(w, { resistFire: level });
    const own = fire(none, { resistFire: 3 });
    expect(own).toBe(12);
    for (const lift of [merc(2), merc(3), merc(5), gear(3), gear(5)]) expect(fire(lift, { resistFire: 3 })).toBe(own);
  });

  test("his points learned under a higher lift raise it at once; once the lift goes, his own stays", () => {
    const world = castWorld('paladin', []);
    const merc: AuraSource = { centre: { x: 40, y: 0 }, id: 'resistCold', level: 5 };
    addAuraSource(world, merc);
    play(world, 0.2, { resistCold: 2 });
    expect(world.player.maxResist?.cold).toBe(8);
    play(world, 0.2, { resistCold: 3 });
    expect(world.player.maxResist?.cold).toBe(12);
    removeAuraSource(world, merc);
    play(world, 0.2, { resistCold: 3 });
    expect(world.player.maxResist?.cold).toBe(12);
  });
});

describe('an aura that strikes strikes round its centre, the strongest alone where two meet', () => {
  test("another unit's Holy Freeze slows the monsters round it, not those round her, and lifts nothing on her", () => {
    const near = dummy(40, 0);
    const far = dummy(1040, 0);
    const world = castWorld('sorceress', [near, far]);
    addAuraSource(world, { centre: { x: 1000, y: 0 }, id: 'holyFreeze', level: 3 });
    play(world, 1.2);
    expect(far.chilledFor).toBeGreaterThan(0);
    expect(far.life).toBeLessThan(far.maxLife);
    expect(near.chilledFor).toBe(0);
    expect(near.life).toBe(near.maxLife);
    expect(world.player.auraLifts).toBeUndefined();
    // D2's Holy Freeze adds its cold to its own bearer's blows alone.
    expect(world.player.attackAdds?.cold ?? 0).toBe(0);
  });

  // HOR-3914: it slowed a cold immune, and for as long whatever its cold resistance, where every other chill does neither.
  test("Holy Freeze's slow, another unit's and his own, skips a cold immune and is shortened by cold resistance", () => {
    const held = (source: 'merc' | 'own') => {
      const plain = dummy(40, 0);
      const half = Object.assign(dummy(0, 40), { resists: { cold: 50 } });
      const immune = Object.assign(dummy(-40, 0), { resists: { cold: 100 } });
      const world = castWorld(source === 'own' ? 'paladin' : 'sorceress', [plain, half, immune]);
      if (source === 'merc') addAuraSource(world, { centre: { x: 0, y: 0 }, id: 'holyFreeze', level: 3 });
      play(world, 0.25, source === 'own' ? { holyFreeze: 3 } : {});
      return [plain.chilledFor, half.chilledFor, immune.chilledFor];
    };
    for (const source of ['merc', 'own'] as const) {
      const [plain, half, immune] = held(source);
      expect(plain, source).toBeGreaterThan(0);
      expect(half, source).toBeGreaterThan(0);
      expect(half, source).toBeLessThan(plain);
      expect(immune, source).toBe(0);
    }
  });

  test('a monster that resists cold stays slowed the whole time it stands in Holy Freeze', () => {
    const tough = Object.assign(dummy(40, 0), { resists: { cold: 75 } });
    const world = castWorld('paladin', [tough]);
    const passives = { holyFreeze: 3 };
    let gaps = 0;
    // The chill wears off frame by frame as enemies.ts's does (castFor moves no monster); from the first pulse on, never out.
    castFor(world, build({}, passives), 1.5, (w) => {
      syncPassives(w.player, passives);
      if (w.time > 0.25 && tough.chilledFor === 0) gaps++;
      tough.chilledFor = Math.max(0, tough.chilledFor - 1 / 60);
    });
    expect(gaps).toBe(0);
  });

  test("a monster in her gear's Holy Fire and a unit's alike burns once a pulse, as in one alone", () => {
    const burnt = (both: boolean) => {
      const e = dummy(40, 0);
      const world = castWorld('sorceress', [e]);
      wearAuras(world, { holyFire: 3 });
      if (both) addAuraSource(world, { centre: { x: 60, y: 0 }, id: 'holyFire', level: 3 });
      play(world, 1.5);
      return e.maxLife - e.life;
    };
    const one = burnt(false);
    expect(one).toBeGreaterThan(0);
    expect(burnt(true)).toBeCloseTo(one, 10);
  });
});

describe("gear's buff auras work for any class (HOR-1691)", () => {
  afterEach(() => useItemStats(null));

  test('"Level 4 Might Aura When Equipped" makes a mod, so it no longer reads grey', () => {
    useItemStats(ITEM_STATS);
    const stats = [{ stat: 'item_aura', value: 4, param: SKILL.might }];
    expect(statMods(stats).map((m) => m.stat)).toEqual(['aura:might']);
    expect(describeStats(stats, 60).every((l) => !l.inert)).toBe(true);
  });

  test("gear's Might raises an Amazon's physical damage, and comes off with the gear", () => {
    const world = castWorld('amazon', []);
    const bare = world.player.mastery.physical;
    wearAuras(world, { might: 2 });
    play(world);
    expect(world.player.mastery.physical).toBeGreaterThan(bare);
    wearAuras(world, {});
    play(world);
    expect(world.player.mastery.physical).toBeCloseTo(bare, 10);
  });
});
