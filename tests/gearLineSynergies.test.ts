// HOR-9242, the owner (7 Dec: "ok build it"): her own class's "+N to <skill>" that she hasn't learned casts the skill
// (HOR-4537) with the damage synergies her learned points give it, as D2's does (D2Skills.cpp: a synergy counts its
// sources' hard points), where since HOR-5261 it took none (Discord, 7 Dec: a Sorceress's "+3 to Glacial Spike" belt
// "bugged"). The owner asked "you sure we are not bringing that problem back?": HOR-5261's Wisp Projector gave every
// class an evolution's carried Oak Sage life. What holds it, each tested here:
//  - her own class's line deals its learned-points synergies, and its hover says so;
//  - another class's skill from gear, a charge and a proc of her own class's deal none;
//  - no item skill's life, defence, absorb or summon stats move with her hard points in its synergy sources;
//  - Wisp Projector on a Paladin, whatever he has learned, gives Oak Sage's level 2 life alone.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { build, castFor, castWorld, dummy, SKILLS } from './castWorld.ts';
import { gearSpiritBoon } from '../src/game/classes/druid.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { gearCasts, lineSynergies, updateGearSkills } from '../src/game/gearSkills.ts';
import { lentTotal } from '../src/game/life.ts';
import { minionsOf } from '../src/game/minions.ts';
import { shownGearDamage } from '../src/game/skillDamage.ts';
import { synergiesOf, synergyBonus, type Learned } from '../src/game/skills.ts';
import type { Player, SkillState, World } from '../src/game/types.ts';
import { SimRandom, useSimRandom } from '../src/game/simRandom.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;

/** A build of `skills` and `passives` that casts none of its own (rested), so what lands is the gear's alone. */
function quiet(skills: Partial<Record<SkillId, number>>, passives: Learned['passives'] = {}): Learned {
  const b = build(skills, passives);
  return { ...b, skills: b.skills.map((s) => ({ ...s, rested: true }) as SkillState) };
}

/**
 * A hero of `cls` holding `learned`, wearing `gear` (or her own class's `skillLevels`), played `seconds` with a monster
 * in reach: the monster's hits, and the world.
 */
function wear(cls: ClassName, learned: Learned, o: { gear?: Record<string, number>; skillLevels?: Player['skillLevels']; seconds?: number; at?: number; strip?: (w: World) => void }) {
  // The same rolls every time (critical strikes, damage ranges), so two plays differ only in what they're given.
  useSimRandom(new SimRandom(9242));
  const target = dummy(o.at ?? 150, 0);
  const world = castWorld(cls, [target]);
  if (o.gear) world.player.gearSkills = { ...o.gear };
  if (o.skillLevels) {
    world.player.skillLevels = { ...o.skillLevels };
    world.player.gearSkills ??= {};
  }
  // As the game has it each frame: updateSkills puts the build on the world before the gear casts (Game.ts step).
  world.held = learned.skills as SkillState[];
  world.heldPassives = learned.passives;
  castFor(world, learned, o.seconds ?? 3, (w) => {
    syncPassives(w.player, learned.passives);
    o.strip?.(w);
    updateGearSkills(w, DT);
  });
  return { world, hits: target.hits };
}

/** A Sorceress's hard points in Glacial Spike's synergy sources: Ice Bolt and Ice Blast maxed. */
const ICE = { iceBolt: 8, iceBlast: 8 } as const;

describe('her own class\'s "+N to <skill>" casts with the damage synergies of her learned points (HOR-9242)', () => {
  test('a Sorceress\'s "+3 to Glacial Spike" with Ice Bolt and Ice Blast learned hits for her synergies on top', () => {
    const learned = quiet(ICE);
    const bonus = synergyBonus('glacialSpike', learned);
    expect(bonus).toBeGreaterThan(0.5);
    const plain = wear('sorceress', quiet({}), { skillLevels: { glacialSpike: 3 } }).hits;
    const hers = wear('sorceress', learned, { skillLevels: { glacialSpike: 3 } }).hits;
    expect(plain.length).toBeGreaterThan(0);
    expect(hers.length).toBe(plain.length);
    expect(hers[0] / plain[0]).toBeCloseTo(1 + bonus, 6);
  });

  test('the strip\'s hover reads what it deals, and its synergies line', () => {
    const learned = quiet(ICE);
    const world = castWorld('sorceress', [dummy(150, 0)]);
    world.player.skillLevels = { glacialSpike: 3 };
    world.player.gearSkills = {};
    world.held = learned.skills as SkillState[];
    const [view] = gearCasts(world);
    expect(view.line).toBe(true);
    const shown = shownGearDamage(world.player, view, learned)!;
    const bare = shownGearDamage(world.player, view)!;
    expect(shown.synergy).toBeCloseTo(synergyBonus('glacialSpike', learned), 9);
    expect(bare.synergy).toBe(0);
    expect(shown.min / bare.min).toBeCloseTo(1 + shown.synergy, 6);
    const hit = wear('sorceress', learned, { skillLevels: { glacialSpike: 3 } }).hits[0];
    expect(shown.min).toBeCloseTo(hit, 6);
  });

  test('gear\'s +skills never count as hard points: +all skills raise her line, not its synergies', () => {
    const learned = quiet(ICE);
    const a = lineSynergies({ cls: 'sorceress' }, 'glacialSpike', true, learned)!;
    // The same build, the same synergies, however many +skills her gear gives (hardLevel reads what was learned).
    expect(a.bonus).toBeCloseTo(synergyBonus('glacialSpike', learned), 9);
    expect(lineSynergies({ cls: 'sorceress' }, 'glacialSpike', true, quiet({}))!.bonus).toBe(0);
  });
});

describe('what still casts with none of her synergies (HOR-5261 holds)', () => {
  test("another class's skill from gear: a Paladin's oskill Glacial Spike, whatever his build, deals the same", () => {
    const paladin = quiet({ holyBolt: 8, blessedHammer: 1 }, { vigor: 5 } as Learned['passives']);
    const plain = wear('paladin', quiet({}), { gear: { 'oskill:glacialSpike': 3 } }).hits;
    const his = wear('paladin', paladin, { gear: { 'oskill:glacialSpike': 3 } }).hits;
    expect(plain.length).toBeGreaterThan(0);
    expect(his).toEqual(plain);
    // Even a build holding the Sorceress's sources would give nothing: it isn't his class's skill.
    expect(lineSynergies({ cls: 'paladin' }, 'glacialSpike', true, quiet(ICE))).toBeNull();
  });

  test('a charge of her own class\'s skill is the item\'s D2 level and only that: no synergies', () => {
    const plain = wear('sorceress', quiet({}), { gear: { 'charge:glacialSpike:20': 30 } }).hits;
    const hers = wear('sorceress', quiet(ICE), { gear: { 'charge:glacialSpike:20': 30 } }).hits;
    expect(plain.length).toBeGreaterThan(0);
    expect(hers).toEqual(plain);
    expect(lineSynergies({ cls: 'sorceress' }, 'glacialSpike', false, quiet(ICE))).toBeNull();
  });

  test('a skill without damage of its own takes none', () => {
    expect(lineSynergies({ cls: 'sorceress' }, 'teleport', true, quiet(ICE))).toBeNull();
    expect(lineSynergies({ cls: 'druid' }, 'oakSage', true, quiet({ heartOfWolverine: 1, summonSpiritWolf: 8 } as Partial<Record<SkillId, number>>))).toBeNull();
  });
});

/** Every skill along `id`'s evolutions (Fire Bolt → Fire Ball → Meteor), `id` too. */
function chainOf(id: SkillId) {
  const out = new Set<string>([id]);
  for (let step = SKILLS[id].evolution?.into, n = 0; step && n < 8; step = SKILLS[step as SkillId].evolution?.into, n++) out.add(step);
  return out;
}

/** What a cast could raise that isn't damage: her life, defence, absorb, resistances and Attack Rating, and her summons'. */
function body(world: World) {
  const p = world.player;
  const r = (n: number | undefined) => (n === undefined ? null : Math.round(n * 1e6) / 1e6);
  return {
    maxLife: r(p.maxLife),
    lent: r(lentTotal(p)),
    defense: r(p.defense),
    defensePercent: r(p.defensePercent),
    absorb: JSON.stringify(p.absorb ?? null),
    resist: JSON.stringify(p.resist ?? null),
    attackRating: r((p as { attackRating?: number }).attackRating),
    summons: minionsOf(world, undefined, true)
      .map((m) => [m.def.group, r(m.maxLife), r(m.climb), r(m.body?.maxLife), r(m.body?.defense)].join(' '))
      .sort(),
  };
}

const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];

describe('no item skill raises life, defence, absorb or summon stats through her hard points (HOR-9242)', () => {
  // Every skill of every class, as her own class's "+3 to <skill>" she hasn't learned, worn by a hero who has learned
  // every other skill and passive of her class to its max: played once as she holds them, and once with her synergy
  // sources for that skill taken away just as the gear casts (World.held, World.heldPassives), the rest of her the same.
  // Whatever the synergies changed, only what the cast deals may differ.
  for (const cls of CLASSES) {
    test(`the ${cls}'s skills`, () => {
      const kit = kitFor(cls)!;
      const ids = Object.keys(kit.skills) as SkillId[];
      const passives = Object.fromEntries(Object.entries(kit.passives).map(([id, p]) => [id, (p as { maxLevel: number }).maxLevel])) as Learned['passives'];
      let raised = 0;
      for (const id of ids) {
        const chain = chainOf(id);
        const learned = quiet(Object.fromEntries(ids.filter((s) => !chain.has(s)).map((s) => [s, SKILLS[s].maxLevel])), passives);
        // Her hard points in this skill's synergy sources (its learned cast's list, skills.ts synergiesOf, and its own
        // D2 list, the weapon recipe's), gone for the gear's cast alone: skills and passives.
        const sources = new Set<string>([...synergiesOf(id), ...(SKILLS[id].synergies ?? [])].map((s) => s.from));
        const strip = (w: World) => {
          w.held = (w.held ?? []).map((s) => (sources.has(s.id) ? { ...s, level: 0 } : s));
          w.heldPassives = Object.fromEntries(Object.entries(w.heldPassives ?? {}).map(([p, l]) => [p, sources.has(p) ? 0 : l]));
        };
        const a = wear(cls, learned, { skillLevels: { [id]: 3 } as Player['skillLevels'], seconds: 2.5, at: 90 });
        const b = wear(cls, learned, { skillLevels: { [id]: 3 } as Player['skillLevels'], seconds: 2.5, at: 90, strip });
        expect(body(a.world), `${cls} ${id}`).toEqual(body(b.world));
        // What it deals only grows with her points, never falls.
        const [dealt, without] = [a.hits.reduce((x, y) => x + y, 0), b.hits.reduce((x, y) => x + y, 0)];
        expect(dealt, `${cls} ${id}`).toBeGreaterThanOrEqual(without * (1 - 1e-9));
        if (dealt > without * 1.01) raised++;
      }
      // And the synergies did reach what some of those skills deal: the sweep would pass with them off.
      expect(raised).toBeGreaterThan(0);
    });
  }
});

describe('Wisp Projector on a Paladin still gives no Oak Sage life past its level 2 (HOR-5261)', () => {
  const WISP = { 'charge:oakSage:2': 15, 'charge:heartOfWolverine:5': 13, 'charge:spiritOfBarbs:7': 11 };
  test('whatever he has learned, his lent life is level 2 Oak Sage\'s +35%', () => {
    const kit = kitFor('paladin')!;
    const every = Object.fromEntries(Object.keys(kit.skills).map((s) => [s, SKILLS[s as SkillId].maxLevel]));
    const passives = Object.fromEntries(Object.entries(kit.passives).map(([id, p]) => [id, (p as { maxLevel: number }).maxLevel])) as Learned['passives'];
    for (const learned of [quiet({}), quiet(every, passives)]) {
      const { world } = wear('paladin', learned, { gear: WISP, seconds: 3, at: 20 });
      const p = world.player;
      expect(lentTotal(p) / (p.maxLife - lentTotal(p))).toBeCloseTo(gearSpiritBoon('oakSage', 2).life, 2);
    }
  });
});
