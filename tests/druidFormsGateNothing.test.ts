// HOR-3151: a Druid's forms gate nothing. Every skill he holds fires on its own timer, his spells, summons and each
// form's blows alike, and he holds every form's bonuses at once; a form is only how he's drawn. The owner's rule for
// an auto-cast game (25 Oct: "d2 rules dont apply here"), where D2's shifted Druid casts no spells.
//
// It replaces the spells-first rule (HOR-498, HOR-1097): he shifted only while his spells recharged, so his spells
// never fired less, but a hybrid with an evolved Fury beside evolved Tornado and Molten Boulder (always due) never
// shifted at all. Those tests' rule still holds, stronger: his spells fire exactly as often with any form as without.
// And HOR-868's turns and HOR-2487's form that runs its time: both forms now strike at once, and a form never runs out.
import { describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castWorld, dummy, SKILLS } from './castWorld.ts';
import { updateSkills, type Learned } from '../src/game/skills.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import { shownForm } from '../src/game/classes/druid.ts';
import { runTimers, updateProjectiles, updateRings, updateZones } from '../src/game/effects.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { Enemy, SkillState, World } from '../src/game/types.ts';

const DT = 1 / 60;

/** Rings of monsters that never die, at `radii`: by default a dense field, from his reach out past his spells'. */
function horde(radii = [40, 70, 110, 160]): Enemy[] {
  const list: Enemy[] = [];
  for (const r of radii) for (let i = 0; i < 12; i++) list.push(dummy(Math.cos((i / 12) * Math.PI * 2) * r, Math.sin((i / 12) * Math.PI * 2) * r));
  return list;
}

/**
 * Plays `learned` for `seconds` in the horde; returns when each skill fired, and the form he's drawn as each frame.
 * From `away` seconds on, the monsters stand 140 yards further off: out of his reach, still near.
 */
function play(learned: Learned, seconds: number, enemies = horde(), away = Infinity) {
  const world: World = castWorld('druid', enemies);
  syncPassives(world.player, learned.passives);
  const skills: SkillState[] = learned.skills.map((s) => ({ ...s, cooldown: 0 }));
  const update = kitFor('druid')!.update!;
  const fired = new Map<SkillId, number[]>(skills.map((s) => [s.id, []]));
  const looks: (string | null)[] = [];
  // Each where it stands: his blows knock them back, and the horde closes in again.
  let homes = world.enemies.map((e) => [e.x, e.y] as const);
  for (let t = 0; t < seconds; t += DT) {
    if (t >= away && t < away + DT) homes = homes.map(([x, y]) => [x + 140, y] as const);
    world.enemies.forEach((e, i) => ([e.x, e.y] = homes[i]));
    world.grid.clear();
    for (const e of world.enemies) world.grid.insert(e);
    const before = skills.map((s) => s.cooldown - DT);
    updateSkills(world, { skills, passives: learned.passives }, DT);
    skills.forEach((s, i) => s.cooldown > before[i] + 1e-9 && fired.get(s.id)!.push(world.time));
    updateProjectiles(world, DT);
    updateRings(world, DT);
    updateZones(world, DT);
    update(world, DT);
    world.time += DT;
    runTimers(world);
    looks.push(shownForm(world));
  }
  return { fired, looks, world };
}

const casts = (learned: Learned, id: SkillId, seconds = 60) => play(learned, seconds).fired.get(id)!.length;

/** Each skill of `with` fires at least as often as in `without` (each held there too). */
function noneFiresLess(without: Learned, held: Learned, seconds = 60) {
  const alone = play(without, seconds).fired;
  const mixed = play(held, seconds).fired;
  for (const [id, times] of alone) expect(mixed.get(id)!.length, id).toBeGreaterThanOrEqual(times.length);
  return mixed;
}

const SPELLS = { arcticBlast: 8, firestorm: 8, eruption: 8, twister: 8 } as const;

describe('his spells never fire less than without the form (HOR-3151, was HOR-498)', { timeout: 30_000 }, () => {
  test('maxed spells beside a werebear, a late Werewolf point or a Shapeshifter\'s forms: each fires as often as without', () => {
    noneFiresLess(build(SPELLS), build({ ...SPELLS, wearbear: 7 }));
    noneFiresLess(build(SPELLS), build({ ...SPELLS, wearwolf: 1 }));
    noneFiresLess(build({ firestorm: 8 }, { shapeShifting: 3 }), build({ firestorm: 8, wearwolf: 8 }, { shapeShifting: 3 }));
  });

  test('evolved spells beside evolved forms: Tornado, Hurricane and Molten Boulder beside Fury and Shock Wave (was HOR-1097)', () => {
    noneFiresLess(build({ tornado: 1, arcticBlast: 8 }, { cycloneArmor: 3 }), build({ tornado: 1, arcticBlast: 8, fury: 1 }, { cycloneArmor: 3, feralRage: 3 }));
    noneFiresLess(build({ hurricane: 1 }, { shapeShifting: 3 }), build({ hurricane: 1, shockWave: 1 }, { shapeShifting: 3 }));
    noneFiresLess(build({ moltenBoulder: 1 }, { shapeShifting: 3, feralRage: 3 }), build({ moltenBoulder: 1, fury: 1, shockWave: 1 }, { shapeShifting: 3, feralRage: 3 }));
  });

  test('his summons, spirits, vines and Armageddon too (was HOR-1217)', () => {
    noneFiresLess(build({ armageddon: 1, summonGrizzly: 1, cycleOfLife: 1, spiritOfBarbs: 1 }), build({ armageddon: 1, summonGrizzly: 1, cycleOfLife: 1, spiritOfBarbs: 1, fury: 1 }, { feralRage: 3 }));
  });
});

describe('the form comes for a hybrid (HOR-3151)', { timeout: 30_000 }, () => {
  test('evolved Fury beside evolved Tornado: he takes the wolf and claws, and Tornado fires as often as without Fury', () => {
    const storm = { cycloneArmor: 3, feralRage: 3 };
    const { fired, looks } = play(build({ tornado: 1, fury: 1 }, storm), 60);
    expect(fired.get('fury')!.length).toBeGreaterThan(30);
    expect(looks.at(-1)).toBe('wolf');
    expect(fired.get('tornado')!.length).toBeGreaterThanOrEqual(casts(build({ tornado: 1 }, storm), 'tornado'));
  });

  test("the report's build: Fury claws, and each of his spells, summons and spirits fires as often as without it", () => {
    const passives = { vitality: 5, fcr: 5, frw: 5, replenish: 5, shapeShifting: 5, feralRage: 5, fireClaws: 5, cycloneArmor: 5, ravenlore: 5, spiritKeeper: 5 };
    const others = { summonGrizzly: 1, hurricane: 1, vines: 1, armageddon: 1, spiritOfBarbs: 1, tornado: 1, twister: 8, volcano: 1, moltenBoulder: 1 };
    const mixed = noneFiresLess(build(others, passives), build({ ...others, fury: 1 }, passives));
    expect(mixed.get('fury')!.length).toBeGreaterThan(30);
  });
});

describe('every form skill fires on its own timer, both forms at once (HOR-3151, was HOR-868)', { timeout: 30_000 }, () => {
  test('wolf and bear together: each form\'s blows come as often as with that form alone', () => {
    const passives = { shapeShifting: 5, feralRage: 5 };
    const both = play(build({ wearwolf: 8, fury: 1, wearbear: 8, shockWave: 1 }, passives), 60).fired;
    for (const alone of [build({ wearwolf: 8, fury: 1 }, passives), build({ wearbear: 8, shockWave: 1 }, passives)]) {
      for (const [id, times] of play(alone, 60).fired) expect(both.get(id)!.length, id).toBeGreaterThanOrEqual(times.length);
    }
  });

  test('he\'s drawn as the form whose blow came last, and holds it 2 s before the other takes it', () => {
    const { looks } = play(build({ wearwolf: 8, wearbear: 8 }), 30);
    // Both forms, by turns, and never himself between them.
    expect(new Set(looks)).toEqual(new Set(['wolf', 'bear']));
    // No look shorter than FORM_HOLD, but the last one, still on.
    const runs: number[] = [];
    looks.forEach((look, i) => (i && look === looks[i - 1] ? runs[runs.length - 1]++ : runs.push(1)));
    expect(runs.length).toBeGreaterThan(5);
    for (const frames of runs.slice(0, -1)) expect(frames * DT).toBeGreaterThanOrEqual(2 - 1e-6);
  });

  test('a rested form leaves the other alone, and its bonuses go with it', () => {
    const learned: Learned = { skills: [{ id: 'wearwolf', level: 3 }, { id: 'wearbear', level: 3, rested: true } as SkillState], passives: {} };
    const { fired, looks } = play(learned, 30);
    expect(fired.get('wearbear')!).toHaveLength(0);
    expect(looks.includes('bear')).toBe(false);
    expect(fired.get('wearwolf')!.length).toBeGreaterThan(50);
  });
});

describe('he holds every form\'s bonuses at once (HOR-3151)', { timeout: 30_000 }, () => {
  const life = (learned: Learned) => play(learned, 1, []).world.player;

  test("the werewolf's and the werebear's life and Defense, both when he holds both, and before any blow", () => {
    const himself = life(build({}));
    const wolf = life(build({ wearwolf: 1 }));
    const bear = life(build({ wearbear: 1 }));
    const both = life(build({ wearwolf: 1, wearbear: 1 }));
    expect(wolf.maxLife).toBeGreaterThan(himself.maxLife);
    expect(bear.maxLife).toBeGreaterThan(wolf.maxLife);
    expect(both.maxLife - himself.maxLife).toBeCloseTo(wolf.maxLife - himself.maxLife + (bear.maxLife - himself.maxLife), -1);
    expect(both.damageReduced ?? 0).toBeCloseTo((wolf.damageReduced ?? 0) + (bear.damageReduced ?? 0), 6);
  });
});

describe('a form never runs out (HOR-3151, was HOR-2487)', { timeout: 30_000 }, () => {
  test('Fury with his Grizzly and vines stays the wolf through a lull with nothing in reach, and a hybrid too', () => {
    for (const learned of [build({ fury: 1, summonGrizzly: 1, vines: 1 }, { shapeShifting: 5 }), build({ fury: 1, hurricane: 1 }, { shapeShifting: 5 })]) {
      // A monster by him for 4 s, then off out of reach for a minute and a half: well past what a form lasted.
      const { looks } = play(learned, 4 + 90, [dummy(40, 0)], 4);
      expect(looks[Math.round(4 / DT) - 1]).toBe('wolf');
      expect(looks.slice(Math.round(4 / DT)).every((look) => look === 'wolf')).toBe(true);
    }
  });

  test('the cards no longer say a form stops his spells or lasts a while', () => {
    for (const id of ['wearwolf', 'wearbear', 'fury', 'maul', 'shockWave'] as const) {
      expect(SKILLS[id].caveat, id).toBeUndefined();
      expect(SKILLS[id].describe(1), id).not.toMatch(/For \d+s|for \d+s you/);
    }
  });
});
