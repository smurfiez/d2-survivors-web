// HOR-1028: a proc or a charge of a skill that's a passive here (Enchant, Venom, Fade, Lower Resist) gives the hero
// that passive at the item's level for D2's length (skills.txt auralencalc), where it read grey and did nothing for
// every class. Spirit Ward's "5% Chance to cast level 8 Fade when struck", Andariel's Visage's "Level 3 Venom (20/20
// Charges)", Pus Spitter's "4% Chance to cast level 1 Lower Resist on striking", by uniqueitems.txt 1.14d.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { castMercProcs, dropMercProcs, gearStateMissiles, mercBodyResist, updateGearSkills } from '../src/game/gearSkills.ts';
import { Sprite, Texture } from 'pixi.js';
import type { MissileAnim } from '../src/game/missiles.ts';
import { enchantFire, GEAR_PASSIVES, gameLevel, venomDose } from '../src/game/gearHooks.ts';
import { resistance, takeHit } from '../src/game/combat.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { enchantAdds, gearTotals, type Item, type StatId } from '../src/game/items.ts';
import { actAs, bringMerc, wearMerc } from '../src/game/merc.ts';
import { newPlayer } from '../src/game/player.ts';
import { describeStats, statMods, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { rollProcs } from '../src/game/gearHooks.ts';
import { lowerResistD2 } from '../src/game/classes/necromancer.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { World } from '../src/game/types.ts';
import { castWorld, dummy, SKILLS } from './castWorld.ts';
import { ITEM_STATS } from './fixtures.ts';

/** skills.txt 1.14d's Ids. */
const SKILL = { enchant: 52, lowerResist: 91, fade: 267, venom: 278 };
const TABLES: ItemStatData = {
  ...ITEM_STATS,
  stats: { ...ITEM_STATS.stats, item_skillonhit: { priority: 160, func: 15, val: 0, pos: '%d%% Chance to cast level %d %s on striking', neg: '', str2: '' } },
  skills: {
    ...ITEM_STATS.skills,
    [SKILL.enchant]: { name: 'Enchant', skill: 'Enchant', cls: 'sor', reqlevel: 18, maxlvl: 20 },
    [SKILL.lowerResist]: { name: 'Lower Resist', skill: 'Lower Resist', cls: 'nec', reqlevel: 30, maxlvl: 20 },
    [SKILL.fade]: { name: 'Fade', skill: 'Fade', cls: 'ass', reqlevel: 18, maxlvl: 20 },
    [SKILL.venom]: { name: 'Venom', skill: 'Venom', cls: 'ass', reqlevel: 30, maxlvl: 20 },
  },
};

/** Runs the gear's skills for `seconds`, syncing her passives each frame as the run does (Game.ts). */
function run(world: World, seconds: number) {
  for (let t = 0; t < seconds; t += 0.5) {
    world.time += 0.5;
    updateGearSkills(world, 0.5);
    syncPassives(world.player, {});
  }
}

describe('procs and charges of a passive here (gearSkills.ts, HOR-1028)', () => {
  beforeEach(() => useItemStats(TABLES));
  afterEach(() => {
    useItemStats(null);
    vi.restoreAllMocks();
  });

  test('they make a mod, so their lines no longer read grey', () => {
    const stats = [
      { stat: 'item_skillongethit', value: 5, param: SKILL.fade, level: 8 },
      { stat: 'item_charged_skill', value: 20, param: SKILL.venom, level: 3 },
      { stat: 'item_skillonhit', value: 4, param: SKILL.lowerResist, level: 1 },
      { stat: 'item_charged_skill', value: 45, param: SKILL.enchant, level: 10 },
    ];
    expect(statMods(stats).map((m) => m.stat)).toEqual(['proc:struck:fade:8', 'charge:venom:3', 'proc:hit:lowerResist:1', 'charge:enchant:10']);
    expect(describeStats(stats, 60).every((l) => !l.inert)).toBe(true);
  });

  test("D2's lengths: Fade 8 lasts 204 s, Venom 3 128 s, Lower Resist 1 20 s, Enchant 10 360 s", () => {
    expect(GEAR_PASSIVES.fade(8)).toBe(204);
    expect(GEAR_PASSIVES.venom(3)).toBe(128);
    expect(GEAR_PASSIVES.lowerResist(1)).toBe(20);
    expect(GEAR_PASSIVES.enchant(10)).toBe(360);
  });

  test("a proc when struck gives a Barbarian Fade at the item's level, and it runs out after D2's length", () => {
    const world = castWorld('barbarian', []);
    const p = world.player;
    p.gearSkills = { 'proc:struck:fade:8': 100 };
    const bare = p.resist?.fire ?? 0;
    rollProcs(world, 'struck');
    run(world, 1);
    expect(p.passiveLevels?.fade).toBe(gameLevel(8, 5));
    expect(p.resist?.fire ?? 0).toBeGreaterThan(bare);
    run(world, 204);
    expect(p.passiveLevels?.fade).toBeUndefined();
    expect(p.resist?.fire ?? 0).toBeCloseTo(bare, 10);
  });

  test("a Lower Resist proc lowers every monster's resistances by D2's at its level (HOR-5884) for its 20 s, whoever wears it", () => {
    const world = castWorld('paladin', []);
    world.player.gearSkills = { 'proc:hit:lowerResist:1': 100 };
    rollProcs(world, 'hit');
    run(world, 0.5);
    expect(world.player.lowerResist).toBe(lowerResistD2(1));
    run(world, 20);
    expect(world.player.lowerResist ?? 0).toBe(0);
  });

  test('charges cast it again once it runs out; her own higher level holds over the item\'s', () => {
    const world = castWorld('assassin', []);
    const p = world.player;
    p.gearSkills = { 'charge:venom:3': 20 };
    run(world, 0.5);
    expect(p.passiveLevels?.venom).toBe(1);
    run(world, 130);
    expect(p.passiveLevels?.venom).toBe(1);
    syncPassives(p, { venom: 4 });
    expect(p.passiveLevels?.venom).toBe(4);
  });
});

// HOR-4025: the passive alone was its class's (the Sorceress's fire skills' +%, the Assassin's claws' poison), so Lava
// Gout's "2% Chance to cast level 10 Enchant on striking" did nothing on a Paladin, and Medusa's Gaze's "10% Chance to
// cast level 7 Lower Resist when struck" nothing on a mercenary. Each now does what D2's does for whoever wears it.
describe("procs of a passive here do D2's on any wearer (HOR-4025)", () => {
  afterEach(() => vi.restoreAllMocks());

  /** A weapon's blow on `p`, as applyGear makes it, so her attacks have a share to carry elements in. */
  const armed = (p: World['player']) => {
    p.blow = { average: 30, flat: 0, physical: 30, elements: {} };
    enchantAdds(p, 0);
  };

  test("Lava Gout's Enchant puts D2's level 10 fire on a Paladin's attacks for its 360 s, then takes it off", () => {
    const world = castWorld('paladin', []);
    const p = world.player;
    armed(p);
    expect(p.weaponElements?.fire ?? 0).toBe(0);
    p.gearSkills = { 'proc:hit:enchant:10': 100 };
    rollProcs(world, 'hit');
    run(world, 0.5);
    expect(p.gearEnchantFire).toBeCloseTo(enchantFire(10), 10);
    expect(p.weaponElements?.fire ?? 0).toBeGreaterThan(0);
    run(world, 360);
    expect(p.gearEnchantFire).toBeUndefined();
    expect(p.weaponElements?.fire ?? 0).toBe(0);
  });

  test("on the Sorceress it's D2's Enchant too: her attacks take its fire, her fire skills none of her passive's +% (HOR-5884)", () => {
    const world = castWorld('sorceress', []);
    const p = world.player;
    armed(p);
    p.gearSkills = { 'charge:enchant:10': 45 };
    run(world, 0.5);
    expect(p.passiveLevels?.enchant).toBe(gameLevel(10, 5));
    expect(p.weaponElements?.fire ?? 0).toBeGreaterThan(0);
    expect(SKILLS.fireBolt.damage!(world, 1).min).toBeCloseTo(SKILLS.fireBolt.damage!(castWorld('sorceress', []), 1).min, 9);
  });

  test("an Iron Wolf's Enchant and the gear's are D2's one Enchant: the stronger counts", () => {
    const world = castWorld('barbarian', []);
    const p = world.player;
    armed(p);
    p.gearSkills = { 'proc:hit:enchant:10': 100 };
    rollProcs(world, 'hit');
    run(world, 0.5);
    const gear = p.weaponElements!.fire!;
    enchantAdds(p, enchantFire(10) / 10);
    expect(p.weaponElements!.fire).toBeCloseTo(gear, 10);
  });

  test("Grief's Venom leaves D2's level 15 poison on a Barbarian's blows, over Venom's 0.4 s", () => {
    const world = castWorld('barbarian', []);
    const p = world.player;
    p.gearSkills = { 'proc:hit:venom:15': 100 };
    rollProcs(world, 'hit');
    run(world, 0.5);
    expect(p.venomPoison).toEqual({ dose: venomDose(15), seconds: 0.4 });
    run(world, GEAR_PASSIVES.venom(15));
    expect(p.venomPoison).toBeUndefined();
  });

  test("D2's numbers: Enchant 1 adds 18 fire on average, Venom 1 a 70 poison dose", () => {
    expect(enchantFire(1)).toBe(18 / 2);
    expect(venomDose(1)).toBe(((24 + 32) / 2 / 4) * 10);
  });

  test("Medusa's Gaze on a mercenary curses the monster striking him with D2's level 7 Lower Resist for its 32 s", () => {
    const hero = newPlayer('amazon', {} as HeroView);
    hero.level = 60;
    const e = dummy(60, 0);
    const world = castWorld('amazon', [e], hero);
    const helm: Item = { id: 'h', base: 'Lich Mask', type: 'head', rarity: 'unique', name: "Medusa's Gaze", level: 76, mods: [{ stat: 'proc:struck:lowerResist:7', value: 100 }] };
    const merc = bringMerc(world, { type: 'rogue', name: 0, worn: { head: helm }, onDeath: () => {} })!;
    expect(resistance(world, e, 'fire')).toBe(0);
    actAs(world, merc.player, () => {
      rollProcs(world, 'struck', e);
      castMercProcs(world);
    });
    expect(lowerResistD2(7)).toBe(51);
    expect(GEAR_PASSIVES.lowerResist(7)).toBe(32);
    expect(e.lowered?.resist?.by).toEqual({ fire: 51, cold: 51, lightning: 51, poison: 51 });
    // Her hits and his take it alike.
    expect(resistance(world, e, 'fire')).toBe(-51);
    expect(actAs(world, merc.player, () => resistance(world, e, 'cold'))).toBe(-51);
    world.time += 32;
    expect(resistance(world, e, 'fire')).toBe(0);
  });

  test("the curse adds only what's past a hero's own Lower Resist, as D2's one Lower Resist on a monster", () => {
    const e = dummy(60, 0);
    const world = castWorld('necromancer', [e]);
    world.player.lowerResist = 40;
    e.lowered = { resist: { by: { fire: 51 }, until: Infinity } };
    expect(resistance(world, e, 'fire')).toBe(-51);
    world.player.lowerResist = 60;
    expect(resistance(world, e, 'fire')).toBe(-60);
  });

  test('his Venom goes on his own blows, never on hers', () => {
    const hero = newPlayer('amazon', {} as HeroView);
    hero.level = 60;
    const e = dummy(60, 0);
    const world = castWorld('amazon', [e], hero);
    const weapon: Item = { id: 'w', base: 'Phase Blade', type: 'weapon', rarity: 'magic', name: 'w', level: 1, mods: [{ stat: 'proc:hit:venom:15', value: 100 }] };
    const merc = bringMerc(world, { type: 'barbarian', name: 0, worn: { weapon }, onDeath: () => {} })!;
    actAs(world, merc.player, () => {
      rollProcs(world, 'hit', e);
      castMercProcs(world);
    });
    expect(merc.player.venomPoison?.dose).toBe(venomDose(15));
    expect(world.player.venomPoison).toBeUndefined();
  });
});

// HOR-4479: Treachery's "5% Chance to cast level 15 Fade when struck" did nothing on a mercenary, as the armors and Slow
// Missiles didn't: his resistances and Defense are set whole as his gear changes (merc.ts setMercLevel). Each now does
// what it does on her, from him.
describe('Fade, Bone Armor, Cyclone Armor and Slow Missiles from a mercenary\'s gear (HOR-4479)', () => {
  const armor = (stat: StatId): Item => ({ id: 'b', base: 'Mage Plate', type: 'body', rarity: 'unique', name: 'Treachery', level: 50, mods: [{ stat, value: 100 }] });

  function hired(stat: StatId) {
    const hero = newPlayer('amazon', {} as HeroView);
    hero.level = 60;
    const e = dummy(60, 0);
    const world = castWorld('amazon', [e], hero);
    const merc = bringMerc(world, { type: 'rogue', name: 0, worn: { body: armor(stat) }, onDeath: () => {} })!;
    const struck = () =>
      actAs(world, merc.player, () => {
        rollProcs(world, 'struck', e);
        castMercProcs(world);
      });
    const frame = () => actAs(world, merc.player, () => castMercProcs(world));
    /** What a physical hit of `amount` takes off his life. */
    const hit = (amount: number) => {
      merc.player.life = merc.player.maxLife;
      actAs(world, merc.player, () => takeHit(world, amount));
      return merc.player.maxLife - merc.player.life;
    };
    return { world, merc, struck, frame, hit };
  }

  test("Treachery's Fade raises his resistances and cuts the physical hits he takes for its length, then goes", () => {
    const { world, merc, struck, frame, hit } = hired('proc:struck:fade:15');
    const resist = merc.player.resist!.fire!;
    const reduced = merc.player.damageReduced ?? 0;
    const plain = hit(1000);
    struck();
    expect(merc.player.passiveLevels?.fade).toBe(gameLevel(15, 5));
    expect(merc.player.resist!.fire).toBeGreaterThan(resist);
    expect(merc.player.resist!.poison).toBe(merc.player.resist!.fire);
    expect(merc.player.damageReduced).toBeGreaterThan(reduced);
    expect(hit(1000)).toBeLessThan(plain);
    // His panel adds it to his resistances, reading him unchanged.
    const raised = merc.player.resist!.fire!;
    expect(mercBodyResist(merc.player).fire).toBeCloseTo(raised - resist);
    expect(merc.player.resist!.fire).toBe(raised);
    // Hers stays as it was.
    expect(world.player.passiveLevels?.fade).toBeUndefined();
    world.time += GEAR_PASSIVES.fade(15) + 0.1;
    frame();
    expect(merc.player.passiveLevels?.fade).toBeUndefined();
    expect(merc.player.resist!.fire).toBe(resist);
    expect(merc.player.damageReduced ?? 0).toBeCloseTo(reduced);
  });

  test('a gear change, a level or wares set him whole and keep his Fade, never twice', () => {
    const { world, merc, struck } = hired('proc:struck:fade:15');
    struck();
    const resist = merc.player.resist!.fire;
    const reduced = merc.player.damageReduced;
    wearMerc(world, { body: armor('proc:struck:fade:15') });
    wearMerc(world, { body: armor('proc:struck:fade:15') });
    expect(merc.player.resist!.fire).toBe(resist);
    expect(merc.player.damageReduced).toBe(reduced);
    // Taken off, it runs on, as a D2 buff does.
    wearMerc(world, {});
    expect(merc.player.resist!.fire).toBe(resist);
  });

  test('it ends as he falls', () => {
    const { merc, struck } = hired('proc:struck:fade:15');
    const resist = merc.player.resist!.fire;
    struck();
    dropMercProcs(merc.player);
    expect(merc.player.resist!.fire).toBe(resist);
    expect(merc.player.passiveLevels?.fade).toBeUndefined();
  });

  test("Bone Armor's bone takes a share of his hits, his own bone, not hers", () => {
    const { world, merc, struck, hit } = hired('proc:struck:boneArmor:10');
    const plain = hit(1000);
    struck();
    expect(merc.player.passiveLevels?.boneArmor).toBe(gameLevel(10, 5));
    expect(hit(1000)).toBeLessThan(plain);
    expect(world.player.absorbHit).toBeUndefined();
  });

  test("Cyclone Armor takes a share of his fire, cold and lightning hits, not poison's, his own pool, not hers (HOR-5085)", () => {
    const { world, merc, struck } = hired('proc:struck:cycloneArmor:5');
    const hit = (amount: number, element: 'fire' | 'poison') => {
      const before = merc.player.life;
      actAs(world, merc.player, () => takeHit(world, amount, false, element));
      const taken = before - merc.player.life;
      merc.player.life = before;
      return taken;
    };
    const fire = hit(200, 'fire');
    const poison = hit(200, 'poison');
    struck();
    expect(hit(200, 'fire')).toBeLessThan(fire);
    expect(hit(200, 'poison')).toBe(poison);
    expect(world.player.absorbHit).toBeUndefined();
  });

  test("his Slow Missiles is hers, every monster's missiles slowed as the Amazon's passive does", () => {
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 60;
    const e = dummy(60, 0);
    const world = castWorld('sorceress', [e], hero);
    const merc = bringMerc(world, { type: 'rogue', name: 0, worn: { body: armor('proc:struck:slowMissiles:18') }, onDeath: () => {} })!;
    actAs(world, merc.player, () => {
      rollProcs(world, 'struck', e);
      castMercProcs(world);
    });
    run(world, 0.5);
    expect(world.player.passiveLevels?.slowMissiles).toBe(gameLevel(18, 5));
    expect(merc.player.passiveLevels?.slowMissiles).toBeUndefined();
  });
});

// HOR-6468: "fade from treachery doesnt work on the hero or the merc". Its resistances, Damage Reduced and curse cut
// were on both (the tests above), but D2's Fade state overlay, the one sign it's up, drew in the Assassin's own update
// alone: a Barbarian's Fade, or any mercenary's, ran unseen. D2 draws a state's overlay on whichever unit has it.
describe("Fade from gear wears D2's Fade overlay on any hero and on the mercenary (HOR-6468)", () => {
  const treachery = (): Item => ({ id: 't', base: 'Ancient Armor', type: 'body', rarity: 'unique', name: 'Treachery', level: 50, mods: [{ stat: 'proc:struck:fade:15', value: 100 }] });
  /** D2's fade overlay, as the extract gives it. */
  const fadeArt = () =>
    ({ frames: [[Texture.EMPTY, Texture.EMPTY]], directions: 1, framesPerDirection: 2, anchorX: 0.5, anchorY: 0.5, fps: 25, blend: 'add', loop: null, explosion: null, overlay: null, light: null }) as unknown as MissileAnim;
  /** Whether D2's fade overlay shows at (x, y) in the run's layer. */
  const fadeAt = (world: World, x: number, y: number) =>
    world.layer.children.some((c) => c instanceof Sprite && c.visible && c.blendMode === 'add' && c.x === x && c.y === y);

  test("a Barbarian struck in Treachery wears it while it runs, and it goes as it ends", () => {
    const world = castWorld('barbarian', []);
    world.art.missiles.fade = fadeArt();
    const p = world.player;
    p.x = 40;
    p.y = 30;
    p.gearSkills = { 'proc:struck:fade:15': 100 };
    expect(gearStateMissiles(p.gearSkills)).toEqual(['fade']);
    rollProcs(world, 'struck');
    run(world, 1);
    expect(p.passiveLevels?.fade).toBe(gameLevel(15, 5));
    expect(fadeAt(world, 40, 30)).toBe(true);
    run(world, GEAR_PASSIVES.fade(15) + 1);
    expect(p.passiveLevels?.fade).toBeUndefined();
    expect(fadeAt(world, 40, 30)).toBe(false);
  });

  test('his Fade draws on him, not on her, and goes as he falls', () => {
    const hero = newPlayer('amazon', {} as HeroView);
    hero.level = 60;
    const e = dummy(60, 0);
    const world = castWorld('amazon', [e], hero);
    world.art.missiles.fade = fadeArt();
    const merc = bringMerc(world, { type: 'rogue', name: 0, worn: { body: treachery() }, onDeath: () => {} })!;
    expect(gearStateMissiles(gearTotals({ body: treachery() }))).toEqual(['fade']);
    // Up at her side, as his first frame stands him (merc.ts step).
    merc.body.standing = true;
    merc.player.x = 90;
    merc.player.y = 70;
    actAs(world, merc.player, () => {
      rollProcs(world, 'struck', e);
      castMercProcs(world);
    });
    run(world, 0.5);
    expect(fadeAt(world, 90, 70)).toBe(true);
    expect(fadeAt(world, hero.x, hero.y)).toBe(false);
    dropMercProcs(merc.player);
    run(world, 0.5);
    expect(fadeAt(world, 90, 70)).toBe(false);
  });
});
