// The pacing review's harness additions (HOR-394): the driver's AFK stand and hit context, and the measures pacing.ts
// prints from a run's record (tools/harness/curves.ts).
import { describe, expect, test } from 'vitest';
import { actChests, actHits, actLife, stood, type CurveRun } from '../tools/harness/curves.ts';
import { hitContext, standsStill } from '../tools/harness/driver.ts';
import type { ProbeAct } from '../tools/harness/summary.ts';

/** A probe act: `start` to `end` seconds, `taken` damage over a maximum life of 100, `deaths` lives lost. */
function probeAct(act: number, start: number, end: number, o: Partial<ProbeAct> = {}): ProbeAct {
  const seconds = end - start;
  return {
    act,
    start,
    end,
    levelIn: 1,
    levelOut: 10,
    killsIn: 0,
    killsOut: 600,
    dealt: {},
    taken: {},
    damageTaken: 0,
    maxLifeSum: 100 * seconds,
    seconds,
    deaths: 0,
    boss: null,
    ...o,
  };
}

function run(o: Partial<CurveRun> = {}): CurveRun {
  return {
    id: 'sorceress-smart-normal-kite-1',
    cls: 'sorceress',
    build: 'smart',
    mode: 'kite',
    difficulty: 'normal',
    run: 1,
    minutes: 60,
    realSeconds: 0,
    error: null,
    end: { reason: 'time limit', act: 1, time: 360, level: 20, kills: 600 },
    probe: { acts: [probeAct(1, 0, 360)], deaths: [], levels: [] },
    ...o,
  };
}

describe('standsStill', () => {
  test('never without afkFrom', () => {
    for (let act = 0; act < 15; act++) expect(standsStill(undefined, act)).toBe(false);
  });

  test('from its act on, as the record numbers acts (1-15)', () => {
    expect(standsStill(1, 0)).toBe(true);
    expect(standsStill(6, 4)).toBe(false);
    expect(standsStill(6, 5)).toBe(true);
    expect(standsStill(11, 9)).toBe(false);
    expect(standsStill(11, 14)).toBe(true);
  });
});

describe('hitContext', () => {
  const hero = { x: 0, y: 0, radius: 12 };
  const at = (x: number, y: number, o: object = {}) => ({ x, y, radius: 10, rank: 'normal', ...o });

  test('the kind by the probe label', () => {
    const kind = (label: string) => hitContext(label, hero, { x: 0, y: 0 }, null, []).kind;
    expect(kind('Fallen')).toBe('melee');
    expect(kind('Dark Archer (champion)')).toBe('melee');
    expect(kind('cr_arrow1 (missile)')).toBe('missile');
    expect(kind('Andariel poison')).toBe('poison');
    expect(kind('sacrifice (self)')).toBe('self');
    expect(kind('fire enchanted death')).toBe('burst');
    expect(kind('Diablo cold touch')).toBe('burst');
    expect(kind('Nihlathak corpse explosion')).toBe('burst');
  });

  test("the attacker's rank, a unique's minion apart", () => {
    const rank = (from: object | null) => hitContext('x', hero, { x: 0, y: 0 }, from as never, []).rank;
    expect(rank(null)).toBe('none');
    expect(rank(at(30, 0))).toBe('normal');
    expect(rank(at(30, 0, { leader: {} }))).toBe('minion');
    expect(rank(at(30, 0, { rank: 'champion' }))).toBe('champion');
    expect(rank(at(30, 0, { rank: 'boss' }))).toBe('unique');
    expect(rank(at(30, 0, { rank: 'actBoss' }))).toBe('actBoss');
  });

  test('surrounded: three or more close on three or more sides, whatever hit her', () => {
    const ring = [at(30, 0), at(-30, 0), at(0, 30)];
    const c = hitContext('Fallen', hero, { x: 1, y: 0 }, ring[0], ring);
    expect(c.close).toBe(3);
    expect(c.sides).toBe(3);
    expect(c.situation).toBe('surrounded');
  });

  test('a blow while walking into its striker, away from it, or standing', () => {
    const striker = at(30, 0);
    expect(hitContext('Fallen', hero, { x: 1, y: 0 }, striker, [striker]).situation).toBe('into');
    expect(hitContext('Fallen', hero, { x: -1, y: 0 }, striker, [striker]).situation).toBe('caught');
    expect(hitContext('Fallen', hero, { x: 0, y: 1 }, striker, [striker]).situation).toBe('caught');
    expect(hitContext('Fallen', hero, { x: 0, y: 0 }, striker, [striker]).situation).toBe('standing');
  });

  test('a missile with nothing close is ranged chip; among a pack, pressed', () => {
    const archer = at(300, 0);
    expect(hitContext('arrow (missile)', hero, { x: 1, y: 0 }, archer, [archer]).situation).toBe('chip');
    const near = at(40, 0);
    expect(hitContext('arrow (missile)', hero, { x: 1, y: 0 }, archer, [archer, near]).situation).toBe('pressed');
  });

  test('a burst, a poison tick or her own Sacrifice is other, crowd or not', () => {
    const ring = [at(30, 0), at(-30, 0), at(0, 30)];
    for (const label of ['sacrifice (self)', 'Andariel poison', 'fire enchanted death']) {
      expect(hitContext(label, hero, { x: 0, y: 0 }, null, ring).situation).toBe('other');
    }
  });

  test('the dead, the retiring and props are not close', () => {
    const c = hitContext('arrow (missile)', hero, { x: 0, y: 0 }, null, [at(20, 0, { dead: true }), at(-20, 0, { retiring: true }), at(0, 20, { rank: 'breakable' })]);
    expect(c.close).toBe(0);
    expect(c.situation).toBe('chip');
  });
});

describe('actLife', () => {
  test('the lowest share by the minute, drinks and healing a minute, her level over the field', () => {
    const r = run({
      perMinute: [
        { minute: 1, act: 1, level: 8, maxLife: 100, damage: 10, monsterLevel: 2, lowest: 0.8, drinks: 1, healed: 30 },
        { minute: 2, act: 1, level: 12, maxLife: 100, damage: 30, monsterLevel: 4, lowest: 0.45, drinks: 2, healed: 0 },
      ],
    } as Partial<CurveRun>);
    r.probe!.acts[0] = probeAct(1, 0, 120);
    const life = actLife(r, 1)!;
    expect(life.lowest).toBe(0.45);
    expect(life.drinks).toBeCloseTo(1.5);
    expect(life.healed).toBeCloseTo(0.15);
    expect(life.gap).toBe(8);
  });

  test("an act she died in reads 0; an older run's life comes from the probe's samples", () => {
    const died = run();
    died.probe!.acts[0] = probeAct(1, 0, 360, { deaths: 1 });
    expect(actLife(died, 1)!.lowest).toBe(0);
    const older = run({ perMinute: [{ minute: 1, act: 1, level: 8, maxLife: 100, damage: 10 }] } as Partial<CurveRun>);
    older.probe!.life = [
      [0, 100, 100],
      [5, 60, 100],
      [10, 90, 100],
      [400, 10, 100],
    ];
    const life = actLife(older, 1)!;
    expect(life.lowest).toBe(0.6);
    expect(life.drinks).toBeNaN();
    expect(life.healed).toBeNaN();
  });

  test("on Nightmare and Hell the field's level is D2's own there, and unknown without it", () => {
    const hard = run({ difficulty: 'hell', perMinute: [{ minute: 1, act: 1, level: 30, maxLife: 100, damage: 0, monsterLevel: 5, d2Level: 68 }] } as Partial<CurveRun>);
    expect(actLife(hard, 1)!.gap).toBe(-38);
    const older = run({ difficulty: 'hell', perMinute: [{ minute: 1, act: 1, level: 30, maxLife: 100, damage: 0, monsterLevel: 5 }] } as Partial<CurveRun>);
    expect(actLife(older, 1)!.gap).toBeNaN();
  });

  test('none for an act the run never played', () => {
    expect(actLife(run(), 3)).toBeNull();
  });
});

describe('actHits', () => {
  test("the run's hit tally where it has one, her own Sacrifice apart from the monsters' damage", () => {
    const r = run({ hits: [{ act: 1, damage: 70, count: 7, cursed: 10, aura: 0, kind: { missile: 40, melee: 10, self: 20 }, rank: { normal: 50, none: 20 }, situation: { chip: 40, caught: 10, other: 20 }, close: { '0': 40 } }] });
    const h = actHits(r, 1)!;
    expect(h.tallied).toBe(true);
    expect(h.total).toBe(50);
    expect(h.self).toBe(20);
    expect(h.kind).toEqual({ missile: 40, melee: 10 });
    expect(h.situation).toEqual({ chip: 40, caught: 10 });
    expect(h.cursed).toBe(10);
  });

  test('an older tally that counted a Sacrifice in a crowd as surrounded loses it from there', () => {
    const r = run({ hits: [{ act: 1, damage: 60, count: 6, cursed: 0, aura: 0, kind: { melee: 10, missile: 20, self: 30 }, rank: {}, situation: { surrounded: 25, chip: 15, other: 20 }, close: {} }] });
    const h = actHits(r, 1)!;
    // Placed 40 against 30 of blows and missiles: 10 of Sacrifice came off surrounded.
    expect(h.situation).toEqual({ surrounded: 15, chip: 15 });
  });

  test("an older run's by the probe's labels, its elites from eliteTaken", () => {
    const r = run();
    r.probe!.acts[0] = probeAct(1, 0, 360, {
      taken: { Fallen: { damage: 5, hits: 1 }, 'arrow (missile)': { damage: 20, hits: 4 }, 'Andariel poison': { damage: 8, hits: 1 }, 'sacrifice (self)': { damage: 9, hits: 3 } },
      eliteTaken: 8,
    });
    const h = actHits(r, 1)!;
    expect(h.tallied).toBe(false);
    expect(h.total).toBe(33);
    expect(h.self).toBe(9);
    expect(h.kind).toEqual({ melee: 5, missile: 20, poison: 8 });
    expect(h.rank).toEqual({ elite: 8, other: 25 });
  });
});

describe('stood', () => {
  test('from the act she stood still from to her death', () => {
    const r = run({ afk: 2, end: { reason: 'died', act: 2, time: 600, level: 30, kills: 900 } });
    r.probe!.acts[1] = probeAct(2, 420, 600, { killsIn: 600, killsOut: 900, damageTaken: 300, levelIn: 25 });
    r.probe!.deaths = [{ t: 600, act: 2, level: 30, killer: 'cr_arrow2 (missile)' }];
    const s = stood(r)!;
    expect(s.from).toBe(2);
    expect(s.minutes).toBeCloseTo(3);
    expect(s.death?.killer).toBe('cr_arrow2 (missile)');
    expect(s.levelIn).toBe(25);
    expect(s.kills).toBeCloseTo(100);
    expect(s.lives).toBeCloseTo(1);
  });

  test('none for a run that never stood, or never reached the act', () => {
    expect(stood(run())).toBeNull();
    expect(stood(run({ afk: 6 }))).toBeNull();
  });
});

describe('actChests', () => {
  test("by act: an act boss's, the level-ups and evolutions", () => {
    const r = run({
      chests: [
        { t: 50, act: 1, level: 8, actBoss: false, lines: ['Fire Bolt level 4', '30 gold'] },
        { t: 200, act: 1, level: 14, actBoss: false, lines: ['Fire Bolt evolved into Fire Ball!', '30 gold'] },
        { t: 400, act: 1, level: 30, actBoss: true, lines: ['Warmth level 2', 'Fire Ball level 1', 'Telekinesis level 1', '40 gold'] },
        { t: 500, act: 2, level: 31, actBoss: false, lines: ['Warmth level 3', '20 gold'] },
      ],
    });
    expect(actChests(r, 1)).toEqual({ chests: 3, actBoss: 1, levelUps: 4, evolutions: 1 });
    expect(actChests(r, 2)).toEqual({ chests: 1, actBoss: 0, levelUps: 1, evolutions: 0 });
    expect(actChests(run(), 1)).toBeNull();
  });
});
