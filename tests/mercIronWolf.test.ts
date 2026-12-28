// The Iron Wolf (HOR-1684): hireling.txt's Eastern Sorceror at his level, his picks on their curves, the Sorceress's
// spells cast from him, Enchant on the hero's attacks, his armors on himself, and his shield that never blocks.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { SKILLS } from '../src/game/skills.ts';
import { hireable, reachAct, type HireSave } from '../src/game/hire.ts';
import { actAs, bringMerc, mercPicks, mercPlayer, mercSkillKits, mercSkillLevel, mercStats, setMercLevel, updateMerc } from '../src/game/merc.ts';
import { kindOf } from '../src/game/mercKinds.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { blockChance, blockHit } from '../src/game/combat.ts';
import { staticShare, wearsArmor } from '../src/game/classes/sorceress.ts';
import { STATIC_ELITE_SHARE } from '../src/game/mercs/ironWolf.ts';
import { CLASS_ART, GLOBAL_MISSILES } from '../src/game/classes/skillArt.ts';
import { runTimers, updateProjectiles, updateRings, updateZones } from '../src/game/effects.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { World } from '../src/game/types.ts';
import { castWorld, dummy, slain } from './castWorld.ts';
import { holding, inHorde } from './hordeArena.ts';
import { seedRandom } from './random.ts';

const wolf = kindOf('ironWolf')!;
/** His open picks at `l`, D2's level of each. */
const level = (l: number, picks: string[]) => Object.fromEntries(mercPicks('ironWolf', picks, mercStats('ironWolf', l)).map((p) => [p.id, p.d2Level]));

describe("hireling.txt's Iron Wolf (Fire - Normal, version 100)", () => {
  test("his life at 30, 60 and 90 is the design's", () => {
    expect([30, 60, 90].map((l) => mercStats('ironWolf', l).life)).toEqual([295, 664, 1303]);
  });
  test('his damage, Dexterity and resistances grow from his rows', () => {
    const at30 = mercStats('ironWolf', 30);
    const at60 = mercStats('ironWolf', 60);
    expect(at30.damage).toEqual([8, 14]);
    expect([at60.dexterity, at60.resist]).toEqual([85, 104]);
  });
  test('he joins at 15, D2 has no Iron Wolf below it', () => {
    expect(mercStats('ironWolf', 1).level).toBe(15);
  });
  test('his body: the Sorceress’s, a sword with all of Strength’s bonus, his own hit sounds', () => {
    const p = mercPlayer('ironWolf', 30);
    expect(p.cls).toBe('sorceress');
    expect(p.weaponBonus).toEqual({ str: 1, dex: 0 });
    expect(p.strDamage).toBe(mercStats('ironWolf', 30).strength / 100);
    expect(p.hireling).toBe('act3hire');
    setMercLevel(p, 'ironWolf', 60);
    expect(p.strDamage).toBe(mercStats('ironWolf', 60).strength / 100);
  });
});

describe('his picks', () => {
  test('Fire Ball and Inferno, his 1.14 template, on their own curves, Inferno rolled first as the file lists it', () => {
    const picks = mercPicks('ironWolf', ['fireBall', 'inferno'], mercStats('ironWolf', 30));
    expect(picks.map((p) => [p.id, p.d2Level, p.chance])).toEqual([
      ['inferno', 10, 60],
      ['fireBall', 8, 30],
    ]);
    expect(mercSkillLevel('ironWolf', 'inferno', 10)).toBe(4);
    // An evolution reads 1 of 1, at its base's maximum already.
    expect(mercSkillLevel('ironWolf', 'fireBall', 8)).toBe(1);
  });
  test("D2R's additions take the curve the design names; Ice Blast Glacial Spike's", () => {
    expect(level(30, ['fireBolt', 'enchant'])).toEqual({ fireBolt: 8, enchant: 8 });
    expect(level(60, ['staticField', 'lightning'])).toEqual({ staticField: 17, lightning: 17 });
    expect(level(30, ['iceBlast', 'frozenArmor'])).toEqual({ iceBlast: 3, frozenArmor: 6 });
    expect(mercPicks('ironWolf', ['iceBlast'], mercStats('ironWolf', 30))[0].chance).toBe(60);
    expect([8, 18, 28].map((l) => mercSkillLevel('ironWolf', 'fireBolt', l))).toEqual([3, 7, 11]);
  });
  test('each opens at its D2 required level', () => {
    expect(level(23, ['chillingArmor', 'glacialSpike'])).toEqual({ glacialSpike: 2 });
    expect(Object.keys(level(24, ['chillingArmor', 'glacialSpike']))).toEqual(['glacialSpike', 'chillingArmor']);
    expect(level(17, ['enchant', 'fireBolt'])).toEqual({ fireBolt: 4 });
  });
  test('the art bank is lent only the two he holds, and Enchant draws none', () => {
    expect(mercSkillKits('ironWolf', ['lightning', 'staticField']).map(([, id]) => id)).toEqual(['lightning', 'staticField']);
    expect(mercSkillKits('ironWolf', ['fireBall', 'enchant']).map(([, id]) => id)).toEqual(['fireBall']);
  });
  test('his spells play in his SC at his cast rate, his sword in his A1, walked into', () => {
    const merc = { type: 'ironWolf' as const, player: mercPlayer('ironWolf', 30), stats: mercStats('ironWolf', 30), picks: ['fireBall', 'inferno'] };
    expect(wolf.swing!(merc, 'fireBall')).toEqual({ time: 18 / 25, mode: 'SC' });
    expect(wolf.swing!(merc, 'attack').mode).toBe('A1');
    expect(wolf.reach!(merc, 'fireBall')).toBe(Infinity);
    expect(wolf.reach!(merc, 'attack')).toBeLessThan(60);
  });
});

describe("Kashya's list", () => {
  test('he opens for the save once Duriel falls, as Act III is reached', () => {
    const save: HireSave = { gold: 1000 };
    reachAct(save, 1);
    expect(hireable(save, 'ironWolf')).toBe(false);
    reachAct(save, 2);
    expect(hireable(save, 'ironWolf')).toBe(true);
  });
});

describe('in a run', () => {
  test('his Fire Ball and Inferno kill in the horde on their own, as an ally', () => {
    seedRandom(7);
    const hero = newPlayer('amazon', {} as HeroView);
    hero.level = 40;
    const fought = inHorde('amazon', holding({}), { player: hero, horde: { count: 20, life: 400 }, seconds: 10, merc: { type: 'ironWolf' } });
    expect(fought.kills).toBeGreaterThan(0.3);
  });

  test("his spells fly as his, the Sorceress's own", () => {
    const hero = newPlayer('barbarian', {} as HeroView);
    hero.level = 30;
    const world = castWorld('barbarian', [dummy(150, 0)], hero);
    const merc = bringMerc(world, { type: 'ironWolf', name: 0, picks: ['chargedBolt', 'lightning'], onDeath: () => {} })!;
    actAs(world, merc.player, () => SKILLS.chargedBolt.cast(world, 3));
    expect(world.projectiles.length).toBeGreaterThan(0);
    expect(world.projectiles.every((p) => p.caster === merc.player && p.ally)).toBe(true);
  });

  test('Frozen Armor goes on him, not on the hero', () => {
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 30;
    const world = castWorld('sorceress', [dummy(150, 0)], hero);
    const merc = bringMerc(world, { type: 'ironWolf', name: 0, picks: ['frozenArmor', 'glacialSpike'], onDeath: () => {} })!;
    actAs(world, merc.player, () => wolf.skills.frozenArmor!.cast(world, merc, 2, 6, null));
    expect(wearsArmor(world, merc.player)).toBe(true);
    expect(wearsArmor(world, hero)).toBe(false);
  });

  test('Enchant adds his fire to the hero’s attacks for D2’s length, then it goes', () => {
    const hero = newPlayer('barbarian', {} as HeroView);
    hero.level = 40;
    const world = castWorld('barbarian', [dummy(150, 0)], hero);
    const merc = bringMerc(world, { type: 'ironWolf', name: 0, picks: ['fireBall', 'enchant'], onDeath: () => {} })!;
    updateMerc(world, 1 / 60);
    const damage = hero.weaponDamage;
    // At 40 his Enchant is Fire Ball's D2 level, 11: D2's lasts 144 s and 24 more a level.
    const d2 = mercPicks('ironWolf', ['enchant'], mercStats('ironWolf', 40))[0].d2Level;
    expect(d2).toBe(11);
    actAs(world, merc.player, () => wolf.skills.enchant!.cast(world, merc, 1, d2, null));
    wolf.upkeep!(world, merc, true, 1 / 60);
    expect(hero.enchantFire).toBeGreaterThan(0);
    expect(hero.weaponElements?.fire).toBeGreaterThan(0);
    expect(hero.weaponDamage).toBeGreaterThan(damage);
    world.time += 144 + 24 * 10 + 1;
    wolf.upkeep!(world, merc, true, 1 / 60);
    expect(hero.enchantFire).toBeUndefined();
    expect(hero.weaponDamage).toBeCloseTo(damage);
  });

  test("his Static Field takes D2's whole share of an elite's or a boss's life, where hers takes a third (HOR-8680)", () => {
    const at = () => {
      const hero = newPlayer('sorceress', {} as HeroView);
      hero.level = 60;
      const normal = dummy(60, 0);
      const boss = Object.assign(dummy(-60, 0), { rank: 'actBoss' });
      const world = castWorld('sorceress', [normal, boss], hero);
      world.grid.insert(normal);
      world.grid.insert(boss);
      return { hero, normal, boss, world };
    };
    const lost = (e: { life: number; maxLife: number }) => 1 - e.life / e.maxLife;
    // His, from him: the share on both alike.
    const his = at();
    const merc = bringMerc(his.world, { type: 'ironWolf', name: 0, picks: ['lightning', 'staticField'], onDeath: () => {} })!;
    Object.assign(merc.player, { x: 0, y: 0 });
    actAs(his.world, merc.player, () => wolf.skills.staticField!.cast(his.world, merc, 5, 17, his.normal));
    expect(STATIC_ELITE_SHARE).toBe(1);
    expect(lost(his.normal)).toBeCloseTo(staticShare(5), 3);
    expect(lost(his.boss)).toBeCloseTo(staticShare(5), 3);
    // Hers: a third on the boss.
    const hers = at();
    Object.assign(hers.hero, { x: 0, y: 0 });
    SKILLS.staticField.cast(hers.world, 5);
    expect(lost(hers.boss)).toBeCloseTo(lost(hers.normal) / 3, 3);
  });

  test('his shield never blocks, as no D2 hireling does', () => {
    const hero = newPlayer('paladin', {} as HeroView);
    const world = castWorld('paladin', [], hero);
    const merc = bringMerc(world, { type: 'ironWolf', name: 0, onDeath: () => {} })!;
    merc.player.block = 60;
    merc.player.stillFor = 1;
    expect(blockChance(merc.player)).toBeGreaterThan(0);
    expect(actAs(world, merc.player, () => blockHit(world))).toBe(false);
  });
});

const MISSILES = 'public/d2/missiles.json';

describe.skipIf(!existsSync(MISSILES))('his picks draw with the art they’re lent (skillArt.ts lent)', () => {
  const manifest: Record<string, { explosion?: string; overlay?: string }> = existsSync(MISSILES) ? JSON.parse(readFileSync(MISSILES, 'utf8')) : {};
  const picks = Object.keys(wolf.skills).filter((id) => id !== 'enchant') as SkillId[];
  test.each(picks)('%s asks for no missile art lending leaves out', (id) => {
    const art = CLASS_ART.sorceress.skills[id];
    const lent = new Set<string>(GLOBAL_MISSILES);
    const queue = [...(art?.missiles ?? []), ...(art?.lent ?? [])];
    for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
      if (lent.has(name)) continue;
      lent.add(name);
      for (const link of [manifest[name]?.explosion, manifest[name]?.overlay]) if (link) queue.push(link);
    }
    const asked = new Set<string>();
    seedRandom(3);
    const hero = newPlayer('amazon', {} as HeroView);
    hero.level = 40;
    const world = castWorld('amazon', [dummy(60, 0), dummy(100, 30), dummy(90, -40), slain(130, 10, 100)], hero) as World;
    world.art.missiles = new Proxy({}, { get: (_, name) => (typeof name === 'string' && asked.add(name), undefined) });
    const merc = bringMerc(world, { type: 'ironWolf', name: 0, picks: [id], onDeath: () => {} })!;
    actAs(world, merc.player, () => SKILLS[id].cast(world, 1));
    for (let t = 0; t < 5; t += 1 / 60) {
      world.grid.clear();
      for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
      updateProjectiles(world, 1 / 60);
      updateRings(world, 1 / 60);
      updateZones(world, 1 / 60);
      wolf.upkeep!(world, merc, true, 1 / 60);
      world.time += 1 / 60;
      runTimers(world);
    }
    expect([...asked].filter((name) => name in manifest && !lent.has(name))).toEqual([]);
  });
});
