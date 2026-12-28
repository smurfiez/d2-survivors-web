// HOR-4537: a "+N to <skill>" gives the hero her own class's skill even when she hasn't learned it, as D2's adds the
// skill with no points in it (Trang-Oul's +18 Fire Ball on a Sorceress): the gear casts it outside her slots at its
// levels, her +all skills on top, until she holds it, when it's levels on hers; an evolution of it she holds doesn't stop it
// (HOR-9058). HOR-4538: a form
// the gear casts holds, as a learned one does (Wolfhowl's Werewolf on a Barbarian turned him back the frame it cast).
import { afterEach, describe, expect, test, vi } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { SKILLS } from '../src/game/skills.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { applyGear, gearTotals, type Item } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { shownForm } from '../src/game/classes/druid.ts';
import { strikeStats } from '../src/game/strikes.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { World } from '../src/game/types.ts';

const DT = 1 / 60;

/** An amulet of `mods`, worn by a new hero of `cls` beside a dummy. */
function wearing(cls: ClassName, mods: Item['mods'], allSkills = 0) {
  const player = newPlayer(cls, {} as never);
  const amulet: Item = { id: 'a', base: 'Amulet', type: 'amulet', rarity: 'unique', name: 'a', level: 1, mods };
  applyGear(player, gearTotals({ amulet }), 1);
  player.allSkills += allSkills;
  const target = dummy(30, 0, 20);
  target.maxLife = target.life = 1e12;
  return { world: castWorld(cls, [target], player), target };
}

/** Plays `learned` for `seconds` as a run does (its skills, then the gear's), the dummy held in reach. */
function play(world: World, learned: Partial<Record<SkillId, number>>, seconds: number, everyFrame?: (w: World) => void) {
  const target = world.enemies[0];
  // What she holds from the first frame, as a run's skills cast before its gear's.
  world.held = build(learned).skills.map((s) => ({ ...s, cooldown: 0 }));
  castFor(world, build(learned), seconds, (w) => {
    target.x = 30;
    target.y = 0;
    updateGearSkills(w, DT);
    syncPassives(w.player, {});
    everyFrame?.(w);
  });
}

/**
 * The levels `id` casts at, by where the cast came from (World.source: her own skill's id, or the gear's): a damage
 * skill's raised level, its card's and gear's (skills.ts updateSkills' third argument).
 */
function casts(id: SkillId) {
  const by: Record<string, number[]> = {};
  const real = SKILLS[id].cast.bind(SKILLS[id]);
  vi.spyOn(SKILLS[id], 'cast').mockImplementation((w, l, raised, ...rest) => {
    const fired = real(w, l, raised, ...rest);
    if (fired) (by[w.source === id ? 'own' : 'gear'] ??= []).push(raised ?? l);
    return fired;
  });
  return by;
}

describe('a "+N to <skill>" gives her own class\'s skill she hasn\'t learned (HOR-4537)', () => {
  afterEach(() => vi.restoreAllMocks());

  test('"+3 to Fire Ball (Sorceress Only)" casts Fire Ball at level 3 for a Sorceress who never drafted it', () => {
    const by = casts('fireBall');
    const { world, target } = wearing('sorceress', [{ stat: 'skill:fireBall', value: 3 }]);
    play(world, {}, 10);
    expect(by.gear?.length).toBeGreaterThan(3);
    expect(new Set(by.gear)).toEqual(new Set([3]));
    expect(target.hits.length).toBeGreaterThan(0);
  });

  test("an oskill on her own class's skill gives all of it (HOR-4792): Trang-Oul's +18 Fire Ball is level 18, her +all skills on top", () => {
    const by = casts('fireBall');
    const { world } = wearing('sorceress', [{ stat: 'oskill:fireBall', value: 18 }], 2);
    play(world, {}, 10);
    expect(new Set(by.gear)).toEqual(new Set([20]));
  });

  test('once she holds it, it casts once, hers, the gear\'s levels raising it', () => {
    const by = casts('fireBall');
    const { world } = wearing('sorceress', [{ stat: 'skill:fireBall', value: 3 }]);
    play(world, { fireBall: 5 }, 10);
    expect(by.gear).toBeUndefined();
    expect(by.own?.length).toBeGreaterThan(0);
  });

  test('an evolution she holds leaves its base to the gear (HOR-9058): Meteor held, the gear casts Fire Ball beside it', () => {
    const by = casts('fireBall');
    const { world } = wearing('sorceress', [{ stat: 'skill:fireBall', value: 3 }]);
    play(world, { meteor: 1 }, 10);
    expect(by.gear?.length).toBeGreaterThan(0);
    expect(new Set(by.gear)).toEqual(new Set([3]));
  });

  test('"+3 to Glacial Spike" beside Blizzard casts Glacial Spike at 3, her +all skills on top (HOR-9058, Discord 3 Dec)', () => {
    const by = casts('glacialSpike');
    const { world } = wearing('sorceress', [{ stat: 'skill:glacialSpike', value: 3 }], 20);
    play(world, { blizzard: 1 }, 10);
    expect(by.gear?.length).toBeGreaterThan(0);
    expect(new Set(by.gear)).toEqual(new Set([23]));
  });

  test("another class's class-only line still gives nothing: \"+3 to Fire Ball (Sorceress Only)\" on a Necromancer", () => {
    const by = casts('fireBall');
    const { world } = wearing('necromancer', [{ stat: 'skill:fireBall', value: 3 }]);
    play(world, {}, 10);
    expect(by.gear).toBeUndefined();
  });

  test('her own class\'s passive she has at its levels while she wears it: "+2 to Warmth" on a Sorceress', () => {
    const { world } = wearing('sorceress', [{ stat: 'skill:warmth', value: 2 }]);
    play(world, {}, 1);
    expect(world.player.passiveLevels?.warmth).toBe(2);
  });
});

describe('a form the gear casts holds (HOR-4538)', () => {
  test("Wolfhowl's Werewolf keeps a Barbarian a wolf, with the wolf's life, as a Druid's own does", () => {
    const { world } = wearing('barbarian', [{ stat: 'oskill:wearwolf', value: 6 }]);
    const life = world.player.maxLife;
    let wolf = 0;
    play(world, {}, 10, (w) => (wolf += shownForm(w) === 'wolf' ? 1 : 0));
    expect(wolf * DT).toBeGreaterThan(9);
    expect(world.player.maxLife).toBeGreaterThan(life);
  });

  test("The Beast's Werebear keeps a Sorceress a bear", () => {
    const { world } = wearing('sorceress', [{ stat: 'oskill:wearbear', value: 3 }]);
    let bear = 0;
    play(world, {}, 10, (w) => (bear += shownForm(w) === 'bear' ? 1 : 0));
    expect(bear * DT).toBeGreaterThan(9);
  });
});

describe('a "+N to <skill>" gives N on every class (HOR-4792)', () => {
  afterEach(() => vi.restoreAllMocks());

  test("Trang-Oul's +18 Fire Ball on a Barbarian is level 18, his +all skills on top: an evolution's max of 1 no longer holds it", () => {
    const by = casts('fireBall');
    const { world } = wearing('barbarian', [{ stat: 'oskill:fireBall', value: 18 }], 9);
    play(world, {}, 10);
    expect(new Set(by.gear)).toEqual(new Set([27]));
  });

  test('the same line deals less on a Barbarian than on a Necromancer: her gear levels grow as her class\'s (HOR-4195, HOR-5884)', () => {
    const dealt = (cls: ClassName) => {
      const { world, target } = wearing(cls, [{ stat: 'oskill:fireBall', value: 18 }], 9);
      play(world, {}, 10);
      return target.hits.reduce((a, b) => a + b, 0);
    };
    const [barbarian, necromancer] = [dealt('barbarian'), dealt('necromancer')];
    expect(barbarian).toBeGreaterThan(0);
    expect(barbarian).toBeLessThan(necromancer * 0.8);
  });

  test("a base skill's line fills its card to its max, the rest raising what it deals: Flamebellow's +18 Inferno casts at 8", () => {
    const at: number[] = [];
    const real = SKILLS.inferno.cast.bind(SKILLS.inferno);
    vi.spyOn(SKILLS.inferno, 'cast').mockImplementation((w, l, ...rest) => {
      const fired = real(w, l, ...rest);
      if (fired) at.push(l);
      return fired;
    });
    const { world } = wearing('barbarian', [{ stat: 'oskill:inferno', value: 18 }]);
    play(world, {}, 10);
    expect(new Set(at)).toEqual(new Set([SKILLS.inferno.maxLevel]));
  });
});

describe('a form the gear cast ends with the gear (HOR-4997)', () => {
  test('Wolfhowl taken off: the Barbarian is drawn as himself, and the wolf\'s guard, critical strike and speed go', () => {
    const { world } = wearing('barbarian', [{ stat: 'oskill:wearwolf', value: 6 }]);
    const { player } = world;
    const was = { reduced: player.damageReduced ?? 0, crit: strikeStats(player).crit, velocity: player.velocity ?? 0 };
    play(world, {}, 5);
    expect(shownForm(world)).toBe('wolf');
    // The wolf's critical strike is on him while he's one.
    expect(strikeStats(player).crit).toBeGreaterThan(was.crit);
    // The helm comes off (its stats taken back, as items.ts unequips).
    const helm: Item = { id: 'a', base: 'Amulet', type: 'amulet', rarity: 'unique', name: 'a', level: 1, mods: [{ stat: 'oskill:wearwolf', value: 6 }] };
    applyGear(player, gearTotals({ amulet: helm }), -1);
    expect(player.gearSkills).toEqual({});
    play(world, {}, 2);
    expect(shownForm(world)).toBeNull();
    expect(player.sprite.form).toBeNull();
    expect(player.damageReduced ?? 0).toBeCloseTo(was.reduced);
    expect(strikeStats(player).crit).toBeCloseTo(was.crit);
    expect(player.velocity ?? 0).toBeCloseTo(was.velocity);
  });
});
