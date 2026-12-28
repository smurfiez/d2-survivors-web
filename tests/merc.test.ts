// The Rogue Scout (HOR-1680): D2's hireling.txt numbers at her level, Kashya's prices and rules, the save's records,
// and her fighting in the horde as a Caster of her own.
import { describe, expect, test } from 'vitest';
import { SKILLS } from '../src/game/skills.ts';
import { activeMerc, bloodRavenFell, debugHire, hire, HIRE_PRICE, hireable, hirePrice, readHireOpen, readMercs, reachAct, resurrect, resurrectPrice, takeBack, mercFell, mercRose, type HireSave } from '../src/game/hire.ts';
import { Texture } from 'pixi.js';
import type { Anim } from '../src/game/sprites.ts';
import { actAs, bringMerc, dressMerc, MERC_BACK, MERC_LIFE, mercOf, mercPicks, mercPlayer, mercSkillLevel, mercStats, mercStatus, reviveMerc, updateMerc } from '../src/game/merc.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { takeHit } from '../src/game/combat.ts';
import { castWorld, dummy } from './castWorld.ts';
import { kindOf } from '../src/game/mercKinds.ts';
import { holding, inHorde } from './hordeArena.ts';
import { seedRandom } from './random.ts';

/** A hire with no gear to hand back (HOR-2347): one handed back here would be a mistake. */
const noGear = () => {
  throw new Error('gear handed back');
};

describe("hireling.txt's Rogue Scout (Fire - Normal, version 100)", () => {
  test("her life at 30, 60 and 90 is the design's (D2's rows grown a level past each)", () => {
    expect([30, 60, 90].map((l) => mercStats('rogue', l).life)).toEqual([288, 774, 1590]);
  });
  test('her Strength and Dexterity grow in eighths, her resistances in quarters', () => {
    const at60 = mercStats('rogue', 60);
    expect([at60.strength, at60.dexterity, at60.resist]).toEqual([107, 159, 108]);
  });
  test("Inner Sight's, Fire Arrow's and Cold Arrow's D2 levels follow LvlPerLvl in 32nds, then this game's scale", () => {
    const d2 = [30, 60, 90].map((l) => mercStats('rogue', l).skills.map((s) => s.d2Level));
    expect(d2).toEqual([
      [9, 9, 9],
      [19, 19, 19],
      [29, 29, 29],
    ]);
    expect([9, 19, 29].map((l) => mercSkillLevel('rogue', 'fireArrow', l))).toEqual([4, 8, 12]);
    expect([9, 19, 29].map((l) => mercSkillLevel('rogue', 'innerSight', l))).toEqual([2, 5, 7]);
  });
  test('she starts at 3, D2 has no Rogue below it, and stops at 98', () => {
    expect(mercStats('rogue', 1).level).toBe(3);
    expect(mercStats('rogue', 120).level).toBe(98);
  });
  test('her body: life at LIFE_SCALE and MERC_LIFE (HOR-1686), a bow, D2 resistances, her own hit sounds', () => {
    const p = mercPlayer('rogue', 30);
    expect(MERC_LIFE).toEqual({ normal: 0.5, nightmare: 1, hell: 1 });
    expect(p.maxLife).toBe(576 * MERC_LIFE.normal);
    expect(p.life).toBe(p.maxLife);
    expect(p.weaponBonus).toEqual({ str: 0, dex: 1 });
    expect(p.resist?.fire).toBe(mercStats('rogue', 30).resist);
    expect(p.hireling).toBe('act1hire');
  });
});

describe("Kashya's prices (a tenth of D2's)", () => {
  test("hire: 10, 35, 100 and 900, and the Frost Grump's 100 (ours, HOR-9101)", () => {
    expect(HIRE_PRICE).toEqual({ rogue: 10, desert: 35, ironWolf: 100, barbarian: 900, frostGrump: 100 });
  });
  test('resurrect: a tenth of min(7.5 × L², 50,000)', () => {
    expect([20, 60, 82, 98].map(resurrectPrice)).toEqual([300, 2700, 5000, 5000]);
  });
});

describe('hiring, keeping and resurrecting', () => {
  const fresh = (gold = 1000): HireSave => ({ gold });
  test('the Rogue is open from the start; the others wait for their acts and their tickets', () => {
    const save = fresh();
    expect(hireable(save, 'rogue')).toBe(true);
    expect(hireable(save, 'desert')).toBe(false);
    reachAct(save, 1);
    expect(save.hireOpen).toBe(2);
    // The Desert Mercenary (HOR-1683) opens with Act II, after Andariel.
    expect(hireable(save, 'desert')).toBe(true);
    reachAct(save, 3);
    expect(save.hireOpen).toBe(3);
    reachAct(save, 4);
    expect(save.hireOpen).toBe(5);
    expect(reachAct(save, 0)).toBe(false);
  });
  test('a hire is paid from the bank, and fights at once', () => {
    const save = fresh(15);
    expect(hire(save, 'sorceress', 'rogue', 7, noGear)).toBe(true);
    expect(save.gold).toBe(5);
    expect(activeMerc(save, 'sorceress')).toEqual({ type: 'rogue', record: { name: 7, picks: ['fireArrow', 'innerSight'] } });
    expect(hire(save, 'barbarian', 'rogue', 1, noGear)).toBe(false);
  });
  test('the first Rogue is free once Blood Raven falls, and only for a class that never hired one', () => {
    const save = fresh(0);
    expect(bloodRavenFell(save, 'amazon')).toBe(true);
    expect(bloodRavenFell(save, 'amazon')).toBe(false);
    expect(hirePrice(save, 'amazon', 'rogue')).toBe(0);
    expect(hire(save, 'amazon', 'rogue', 3, noGear)).toBe(true);
    expect(hirePrice(save, 'amazon', 'rogue')).toBe(10);
    expect(bloodRavenFell(save, 'amazon')).toBe(false);
  });
  test('a fallen Rogue stays dead until Kashya resurrects her, at her level’s price', () => {
    const save = fresh(400);
    hire(save, 'necromancer', 'rogue', 2, noGear);
    mercFell(save, 'necromancer');
    expect(activeMerc(save, 'necromancer')?.record.dead).toBe(true);
    expect(resurrect(save, 'necromancer', 30)).toBe(false);
    expect(resurrect(save, 'necromancer', 20)).toBe(true);
    expect(save.gold).toBe(400 - 10 - 300);
    expect(activeMerc(save, 'necromancer')?.record.dead).toBeUndefined();
    expect(resurrect(save, 'necromancer', 20)).toBe(false);
  });
  test('one kept waiting with Kashya comes back free', () => {
    const save = fresh();
    hire(save, 'paladin', 'rogue', 1, noGear);
    save.mercs!.paladin!.hired.desert = { name: 4, picks: ['jab', 'prayer'] };
    save.mercs!.paladin!.active = 'desert';
    const gold = save.gold;
    expect(takeBack(save, 'paladin', 'rogue')).toBe(true);
    expect(save.gold).toBe(gold);
    expect(activeMerc(save, 'paladin')?.type).toBe('rogue');
    expect(takeBack(save, 'paladin', 'rogue')).toBe(false);
  });
  test('?merc=rogue hires one free, or stands a fallen one up', () => {
    const save = fresh(0);
    expect(debugHire(save, 'druid', 'rogue')).toBe(true);
    expect(debugHire(save, 'druid', 'rogue')).toBe(false);
    mercFell(save, 'druid');
    expect(debugHire(save, 'druid', 'rogue')).toBe(true);
    expect(activeMerc(save, 'druid')?.record.dead).toBeUndefined();
  });
});

describe('his picks (design §2)', () => {
  test('he fights with the picks his type can cast, in his rows’ order, at their Chance', () => {
    const at30 = mercStats('rogue', 30);
    expect(mercPicks('rogue', ['fireArrow', 'innerSight'], at30).map((p) => [p.id, p.level, p.chance])).toEqual([
      ['innerSight', 2, 10],
      ['fireArrow', 4, 160],
    ]);
  });
  test('a pick his type can’t cast is passed by, not assumed', () => {
    expect(mercPicks('rogue', ['jab', 'fireArrow'], mercStats('rogue', 30)).map((p) => p.id)).toEqual(['fireArrow']);
    expect(mercPicks('desert', ['jab', 'prayer'], mercStats('rogue', 30))).toEqual([]);
  });
  test('her other arrows (HOR-2971): Cold on the Ice rows’ curve, Fire’s own; Exploding on Fire’s; Freezing on Cold’s, from 30', () => {
    const at30 = mercStats('rogue', 30);
    const fire = mercPicks('rogue', ['fireArrow'], at30)[0];
    for (const id of ['coldArrow', 'explodingArrow']) {
      const [pick] = mercPicks('rogue', [id], at30);
      expect([pick.id, pick.d2Level, pick.level, pick.chance]).toEqual([id, fire.d2Level, fire.level, fire.chance]);
    }
    expect(mercPicks('rogue', ['freezingArrow'], mercStats('rogue', 29))).toEqual([]);
    expect(mercPicks('rogue', ['freezingArrow'], at30).map((p) => [p.id, p.level])).toEqual([['freezingArrow', 1]]);
  });
});

describe('the save holds them small and reads them leniently (HOR-1338)', () => {
  test('his worn items each through the save’s item reader, the bad ones dropped (his panel’s, HOR-1682)', () => {
    const helm = { id: 'x', base: 'cap', rarity: 'normal' };
    const ring = { id: 'r', base: 'Ring', rarity: 'magic' };
    // His rings and amulet are slots of his since HOR-8679: a good ring kept, a bad amulet dropped, as his other slots;
    // a slot no hireling has (ring3) dropped whatever it holds.
    const worn = { head: helm, body: 'junk', ring1: ring, amulet: 'junk', ring3: ring };
    const read = readMercs({ amazon: { active: 'rogue', hired: { rogue: { name: 1, picks: ['fireArrow', 'innerSight'], worn } } } }, ['amazon'], (v) =>
      typeof v === 'object' && v ? (v as never) : null,
    );
    expect(read?.amazon?.hired.rogue?.worn).toEqual({ head: helm, ring1: ring });
  });
  test('what makes sense is kept, the rest dropped, never the save', () => {
    const read = readMercs(
      {
        amazon: { active: 'rogue', hired: { rogue: { name: 45, picks: ['fireArrow', 'innerSight'], dead: true }, desert: 'junk', wizard: {} } },
        sorceress: { active: 'barbarian', hired: {} },
        notAClass: { active: 'rogue', hired: { rogue: { name: 1 } } },
        paladin: { freeRogue: true, hired: {} },
      },
      ['amazon', 'sorceress', 'paladin'],
    );
    expect(read).toEqual({
      amazon: { active: 'rogue', hired: { rogue: { name: 45 % 41, picks: ['fireArrow', 'innerSight'], dead: true } } },
      paladin: { hired: {}, freeRogue: true },
    });
    expect(readMercs('nonsense', ['amazon'])).toBeUndefined();
    expect([1, 2, 3, 5, 4, '2', null].map(readHireOpen)).toEqual([1, 2, 3, 5, undefined, undefined, undefined]);
  });
});

describe('in a run', () => {
  test('she joins at her hire level and her level is the hero’s', () => {
    const hero = newPlayer('sorceress', {} as HeroView);
    const world = castWorld('sorceress', [], hero);
    bringMerc(world, { type: 'rogue', name: 3, onDeath: () => {} });
    updateMerc(world, 1 / 60);
    expect(mercStatus(world)?.joinsAt).toBe(3);
    expect(world.merc?.standing).toBe(false);
    hero.level = 40;
    updateMerc(world, 1 / 60);
    expect(world.merc?.standing).toBe(true);
    expect(mercStatus(world)).toMatchObject({ level: 40, joinsAt: null, dead: false, name: 'Rogue Scout' });
  });

  test('acting as her, world.player is her body and what she deals is an ally’s; the hero comes back after', () => {
    const hero = newPlayer('paladin', {} as HeroView);
    const world = castWorld('paladin', [], hero);
    const rogue = bringMerc(world, { type: 'rogue', name: 0, onDeath: () => {} })!;
    const seen = actAs(world, rogue.player, () => [world.player, world.ally, world.acting]);
    expect(seen).toEqual([rogue.player, true, rogue.player]);
    expect(world.player).toBe(hero);
    expect(world.acting).toBeUndefined();
  });

  test('a hit on her is hers: her life, not the hero’s; at none she falls and the save is told', () => {
    const hero = newPlayer('barbarian', {} as HeroView);
    hero.level = 30;
    const world = castWorld('barbarian', [], hero);
    let told = 0;
    const rogue = bringMerc(world, { type: 'rogue', name: 0, onDeath: () => told++ })!;
    updateMerc(world, 1 / 60);
    const heroLife = hero.life;
    actAs(world, rogue.player, () => takeHit(world, 100, true));
    expect(rogue.player.life).toBeLessThan(rogue.player.maxLife);
    expect(hero.life).toBe(heroLife);
    actAs(world, rogue.player, () => takeHit(world, 1e6, true));
    updateMerc(world, 1 / 60);
    expect(told).toBe(1);
    expect(mercStatus(world)?.dead).toBe(true);
    expect(world.merc?.standing).toBe(false);
  });

  test('resurrected mid-run (HOR-1687, a smith’s or Charsi’s): up at full life at the hero’s side and level, her death forgotten', () => {
    const hero = newPlayer('necromancer', {} as HeroView);
    hero.level = 50;
    hero.x = 300;
    hero.y = 200;
    const world = castWorld('necromancer', [], hero);
    const save: HireSave = { gold: 20_000 };
    hire(save, 'necromancer', 'rogue', 0, noGear);
    mercFell(save, 'necromancer');
    // She fell in an earlier run, at a lower level, and came into this one dead.
    hero.level = 20;
    const rogue = bringMerc(world, { type: 'rogue', name: 0, dead: true, onDeath: () => {} })!;
    hero.level = 50;
    expect(resurrect(save, 'necromancer', 50)).toBe(true);
    expect(reviveMerc(world)).toBe(true);
    expect(save.gold).toBe(20_000 - 10 - resurrectPrice(50));
    expect(activeMerc(save, 'necromancer')?.record.dead).toBeUndefined();
    updateMerc(world, 1 / 60);
    expect(world.merc?.standing).toBe(true);
    expect(mercStatus(world)).toMatchObject({ level: 50, dead: false });
    expect(rogue.player.life).toBe(rogue.player.maxLife);
    expect(Math.hypot(rogue.player.x - hero.x, rogue.player.y - hero.y)).toBeLessThan(100);
    // Once up she isn't raised again.
    expect(reviveMerc(world)).toBe(false);
  });

  test('fallen, she gets up again on her own after MERC_BACK seconds of play, at full life at the hero’s side, the save told (HOR-8762)', () => {
    const hero = newPlayer('barbarian', {} as HeroView);
    hero.level = 40;
    hero.x = 300;
    hero.y = 200;
    const world = castWorld('barbarian', [], hero);
    let back = 0;
    const rogue = bringMerc(world, { type: 'rogue', name: 0, onDeath: () => {}, onBack: () => back++ })!;
    updateMerc(world, 1 / 60);
    actAs(world, rogue.player, () => takeHit(world, 1e6, true));
    updateMerc(world, 1 / 60);
    expect(mercStatus(world)).toMatchObject({ dead: true, back: 0 });
    // Half her seconds: still down, halfway back.
    for (let t = 0; t < (MERC_BACK / 2) * 60; t++) updateMerc(world, 1 / 60);
    expect(mercStatus(world)?.dead).toBe(true);
    expect(mercStatus(world)?.back).toBeCloseTo(0.5, 1);
    expect(back).toBe(0);
    for (let t = 0; t < (MERC_BACK / 2) * 60 + 2; t++) updateMerc(world, 1 / 60);
    expect(back).toBe(1);
    expect(mercStatus(world)).toMatchObject({ dead: false, back: null });
    expect(rogue.player.life).toBe(rogue.player.maxLife);
    expect(world.merc?.standing).toBe(true);
    expect(Math.hypot(rogue.player.x - hero.x, rogue.player.y - hero.y)).toBeLessThan(100);
  });

  test('fallen in an earlier run before her seconds were out, she is up at the run’s first frame (HOR-8762)', () => {
    const hero = newPlayer('amazon', {} as HeroView);
    hero.level = 30;
    const world = castWorld('amazon', [], hero);
    const save: HireSave = { gold: 1000 };
    hire(save, 'amazon', 'rogue', 0, noGear);
    mercFell(save, 'amazon');
    bringMerc(world, { type: 'rogue', name: 0, dead: true, onDeath: () => {}, onBack: () => mercRose(save, 'amazon') });
    updateMerc(world, 1 / 60);
    expect(mercStatus(world)?.dead).toBe(false);
    expect(activeMerc(save, 'amazon')?.record.dead).toBeUndefined();
    // Free: no gold taken.
    expect(save.gold).toBe(1000 - 10);
  });

  test('in the horde she kills on her own, her bow and her Fire Arrow, as an ally', () => {
    seedRandom(5);
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 40;
    // The hero holds nothing that deals damage: what dies is hers.
    const alone = inHorde('sorceress', holding({}), { player: hero, horde: { count: 20, life: 400 }, seconds: 10, merc: { type: 'rogue' } });
    expect(alone.kills).toBeGreaterThan(0.5);
  });

  test.each(['coldArrow', 'explodingArrow', 'freezingArrow'] as const)('her %s flies from her, as hers (HOR-2971)', (id) => {
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 40;
    const world = castWorld('sorceress', [dummy(150, 0)], hero);
    const rogue = bringMerc(world, { type: 'rogue', name: 0, picks: [id, 'innerSight'], onDeath: () => {} })!;
    const [pick] = mercPicks('rogue', [id], rogue.stats);
    actAs(world, rogue.player, () => kindOf('rogue')!.skills[id]!.cast(world, rogue, pick.level, pick.d2Level, world.enemies[0]));
    expect(world.projectiles.length).toBeGreaterThan(0);
    expect(world.projectiles.every((p) => p.caster === rogue.player && p.ally)).toBe(true);
  });

  test('her arrows land as her: a crit of hers, never the hero’s gear', () => {
    const hero = newPlayer('amazon', {} as HeroView);
    hero.level = 30;
    const e = dummy(150, 0);
    const world = castWorld('amazon', [e], hero);
    const rogue = bringMerc(world, { type: 'rogue', name: 0, onDeath: () => {} })!;
    actAs(world, rogue.player, () => SKILLS.fireArrow.cast(world, 4));
    expect(world.projectiles.every((p) => p.caster === rogue.player && p.ally)).toBe(true);
    expect(mercOf(world)).toBe(rogue);
  });
});

describe('his drawn size (HOR-2284)', () => {
  // A look of one direction and one frame per mode, as loadMercLook's packed sheets give one: drawn at 1, as the hero's.
  const anim = (): Anim => ({ frames: [[new Texture()]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.9 });
  const look = () => ({ NU: anim(), RN: anim(), A1: anim(), SC: anim(), DT: anim() });

  test.each(['rogue', 'desert', 'ironWolf', 'barbarian'] as const)('a %s whose look loads after his first frame draws at his art’s scale, not the stand-in’s', (type) => {
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 40;
    const world = castWorld('sorceress', [], hero);
    const merc = bringMerc(world, { type, name: 0, onDeath: () => {} })!;
    // His files are still coming (a slow line, a cold cache): his first frames draw the stand-in, sized to his body.
    updateMerc(world, 1 / 60);
    expect(merc.sprite?.scale.x).toBe(merc.player.radius / 4);
    dressMerc(world, look());
    for (let i = 0; i < 30; i++) updateMerc(world, 1 / 60);
    expect([merc.sprite?.scale.x, merc.sprite?.scale.y]).toEqual([1, 1]);
    expect(merc.sprite?.anchor.y).toBe(0.9);
  });

  test('dressed before his first frame, he draws at 1 from the start', () => {
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 40;
    const world = castWorld('sorceress', [], hero);
    const merc = bringMerc(world, { type: 'desert', name: 0, onDeath: () => {} })!;
    dressMerc(world, look());
    updateMerc(world, 1 / 60);
    expect(merc.sprite?.scale.x).toBe(1);
  });
});
