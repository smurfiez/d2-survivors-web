// D2's weapon recipe (HOR-6337, src/game/weaponRecipe.ts) checked as a D2 calculator: a hero, a weapon and a skill level,
// D2's hit worked out by hand from docs/design/2026-11-04-weapon-recipe-spec.md section 1, against the game's.
import { beforeAll, describe as describeAll, expect, test } from 'vitest';
import { extracted, heroOf, loadD2 } from './classArena.ts';
import { castWorld } from './castWorld.ts';
import { ALL_SKILLS as SKILLS } from '../src/game/classes/index.ts';
import { attackPower, blowElements, elementPool, physicalPool } from '../src/game/combat.ts';
import { LIFE_PER_HP } from '../src/game/bestiary.ts';
import { critPart } from '../src/game/strikes.ts';
import type { EquipSlot, Item, Mod } from '../src/game/items.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { World } from '../src/game/types.ts';

// Every case reads D2's tables (public/d2: the bases, the monsters): none in a cloud checkout, so all skip (HOR-8183).
beforeAll(() => {
  if (extracted) loadD2();
});
const describe = describeAll.skipIf(!extracted);

/** A plain weapon or armour of `base` with `mods`. */
const item = (base: string, type: Item['type'], mods: Mod[] = []): Item => ({ id: `${base}-${mods.length}`, base, type, rarity: 'magic', name: base, level: 1, mods });

/** A level-90 hero of `cls` wearing `equipped`, no attributes spent, no passives. */
const hero = (cls: ClassName, equipped: Partial<Record<EquipSlot, Item>>) => heroOf(cls, 90, [], {}, equipped);

/** A world casting skill `id` at card level `level` for `player`, with its synergies at D2's value as given. */
function casting(cls: ClassName, player: ReturnType<typeof hero>, id: string, synergy = 0, bonus = 0): World {
  const world = castWorld(cls, undefined, player);
  world.source = id;
  world.element = SKILLS[id as keyof typeof SKILLS].element;
  world.weaponSynergy = synergy;
  world.skillBonus = bonus;
  return world;
}

/** The skill's hit as the game hands it on (its `damage`, the character screen's). */
const hitOf = (world: World, id: string, level: number) => SKILLS[id as keyof typeof SKILLS].damage!(world, level).min;

/**
 * Today's blow of a base skill at `level`, which gear's elements ride as they do today (weaponRecipe.ts WeaponPart.old):
 * its number before the recipe (SkillDef.growth, its old damage curve) times attackPower.
 */
const todays = (world: World, id: string, level: number) => SKILLS[id as keyof typeof SKILLS].growth!(level) * attackPower(world, 'physical');

// A Berserker Axe: weapons.txt 24-71, two-handed for a Barbarian beside nothing, one-handed. Its average 47.5.
const AXE = 47.5;

describe('the Barbarian (HOR-6337)', () => {
  test("Frenzy at 20 points: the axe's average × (1 + its +350%) × (1 + the pool + D2's +185%), × LIFE_PER_HP", () => {
    const p = hero('barbarian', { weapon: item('Berserker Axe', 'weapon', [{ stat: 'enhancedDamage', value: 350 }]) });
    const world = casting('barbarian', p, 'frenzy');
    const d2 = AXE * 4.5 * (physicalPool(p) + 1.85) * LIFE_PER_HP;
    expect(hitOf(world, 'frenzy', 1)).toBeCloseTo(d2, 6);
  });

  test("the weapon's own Enhanced Damage raises its base; Enhanced Damage worn elsewhere joins the sum", () => {
    const onWeapon = hero('barbarian', { weapon: item('Berserker Axe', 'weapon', [{ stat: 'enhancedDamage', value: 100 }]) });
    const onHelm = hero('barbarian', { weapon: item('Berserker Axe', 'weapon'), head: item('Cap', 'head', [{ stat: 'enhancedDamage', value: 100 }]) });
    const pool = physicalPool(onWeapon);
    expect(physicalPool(onHelm)).toBeCloseTo(pool, 9);
    expect(hitOf(casting('barbarian', onWeapon, 'doubleSwing'), 'doubleSwing', 8)).toBeCloseTo(AXE * 2 * pool * LIFE_PER_HP, 6);
    expect(hitOf(casting('barbarian', onHelm, 'doubleSwing'), 'doubleSwing', 8)).toBeCloseTo(AXE * (pool + 1) * LIFE_PER_HP, 6);
  });

  test("synergies and gear's +skills add into the sum: Frenzy with 320% of synergies and +2 skills (10 D2 levels at his weapon skills' 5 a level, HOR-8656: +50%)", () => {
    const p = hero('barbarian', { weapon: item('Berserker Axe', 'weapon') });
    const d2 = AXE * (physicalPool(p) + 1.85 + 0.5 + 3.2) * LIFE_PER_HP;
    expect(hitOf(casting('barbarian', p, 'frenzy', 3.2, 2), 'frenzy', 1)).toBeCloseTo(d2, 6);
  });

  test("gear's elements are D2's, flat (HOR-8656): a 50-250 lightning add adds its average by lightning's pool, whatever the weapon", () => {
    const LIGHTNING: Mod[] = [{ stat: 'lightningMinDamage', value: 50 }, { stat: 'lightningMaxDamage', value: 250 }];
    for (const ed of [0, 350]) {
      const plain = hero('barbarian', { weapon: item('Berserker Axe', 'weapon', [{ stat: 'enhancedDamage', value: ed }]) });
      const charged = hero('barbarian', { weapon: item('Berserker Axe', 'weapon', [{ stat: 'enhancedDamage', value: ed }, ...LIGHTNING]) });
      for (const id of ['doubleSwing', 'bash']) {
        const more = hitOf(casting('barbarian', charged, id), id, 8) - hitOf(casting('barbarian', plain, id), id, 8);
        // D2's: the lightning's average, its element's pool and gear's +% Damage, in this game's life; never the
        // physical sum, so the axe's +350% leaves it as it was.
        expect(more).toBeCloseTo(150 * charged.might * elementPool(charged, 'lightning') * LIFE_PER_HP, 6);
      }
    }
  });

  test('a crit doubles the physical part alone: the hit less its elements', () => {
    const p = hero('barbarian', { weapon: item('Berserker Axe', 'weapon', [{ stat: 'fireMinDamage', value: 100 }, { stat: 'fireMaxDamage', value: 100 }]) });
    const world = casting('barbarian', p, 'frenzy');
    const hit = hitOf(world, 'frenzy', 1);
    const fire = blowElements(world)!.fire!;
    expect(fire).toBeCloseTo((100 * p.might * elementPool(p, 'fire') * LIFE_PER_HP) / hit, 9);
    expect(critPart(world)).toBeCloseTo(1 - fire, 9);
  });

  test("Double Swing at card level 1 is a whole blow, as D2's at any level: a skill level raises only its percentage", () => {
    const p = hero('barbarian', { weapon: item('Berserker Axe', 'weapon') });
    const world = casting('barbarian', p, 'doubleSwing');
    expect(hitOf(world, 'doubleSwing', 1)).toBeCloseTo(hitOf(world, 'doubleSwing', 8), 9);
    expect(hitOf(world, 'doubleSwing', 1)).toBeCloseTo(AXE * physicalPool(p) * LIFE_PER_HP, 6);
  });

  test("Whirlwind at 20 points: D2's −50% +8% a level, +102%", () => {
    const p = hero('barbarian', { weapon: item('Berserker Axe', 'weapon') });
    expect(hitOf(casting('barbarian', p, 'whirlwind'), 'whirlwind', 8)).toBeCloseTo(AXE * (physicalPool(p) + 1.02) * LIFE_PER_HP, 6);
  });

  test("with no weapon worn, his starting Hand Axe's (weapons.txt 3-6)", () => {
    const p = hero('barbarian', {});
    expect(hitOf(casting('barbarian', p, 'doubleSwing'), 'doubleSwing', 8)).toBeCloseTo(4.5 * physicalPool(p) * LIFE_PER_HP, 6);
  });
});

// A Short Sword: weapons.txt 2-7, its average 4.5.
const SWORD = 4.5;

describe('the Paladin (HOR-6337)', () => {
  const sword = () => hero('paladin', { weapon: item('Short Sword', 'weapon') });

  test("Zeal at 20 points: D2's calc2, +6% a point past the fourth, +96%", () => {
    const p = sword();
    expect(hitOf(casting('paladin', p, 'zeal'), 'zeal', 8)).toBeCloseTo(SWORD * (physicalPool(p) + 0.96) * LIFE_PER_HP, 6);
  });

  test("Charge at 20 points: +100% and +25% a point, +575%, with Vigor's and Might's synergies in the sum", () => {
    const p = sword();
    expect(hitOf(casting('paladin', p, 'charge', 2), 'charge', 8)).toBeCloseTo(SWORD * (physicalPool(p) + 5.75 + 2) * LIFE_PER_HP, 6);
  });

  test("Smite keeps today's blow, the weapon's elements in it: D2's strikes with the shield, never the weapon (the owner, 4 Nov)", () => {
    const p = hero('paladin', { weapon: item('Short Sword', 'weapon', [{ stat: 'fireMinDamage', value: 50 }, { stat: 'fireMaxDamage', value: 50 }]), shield: item('Buckler', 'shield') });
    const world = casting('paladin', p, 'smite');
    expect(hitOf(world, 'smite', 8)).toBeCloseTo(todays(world, 'smite', 8), 6);
  });

  test('Sacrifice, Smite and Vengeance never critically strike, as D2 deals them apart from its offensive pass', () => {
    const p = sword();
    for (const id of ['sacrifice', 'smite', 'vengeance', 'bloodrise', 'almaNegra', 'rusthandle']) expect(critPart(casting('paladin', p, id))).toBe(0);
    expect(critPart(casting('paladin', p, 'zeal'))).toBeGreaterThan(0);
  });

  test("Passion is Zeal at 20 points, with Zeal's Sacrifice synergy", () => {
    const p = sword();
    expect(hitOf(casting('paladin', p, 'fanaticZeal', 1.2), 'fanaticZeal', 1)).toBeCloseTo(SWORD * (physicalPool(p) + 0.96 + 1.2) * LIFE_PER_HP, 6);
  });
});

describe('the Druid (HOR-6337)', () => {
  // A Club: weapons.txt 1-6, its average 3.5.
  const club = () => hero('druid', { weapon: item('Club', 'weapon') });

  test("the werewolf's claw is a plain weapon blow; the werebear's has its form's +55% and +8% a level, +207% at 20", () => {
    const p = club();
    expect(hitOf(casting('druid', p, 'wearwolf'), 'wearwolf', 8)).toBeCloseTo(3.5 * physicalPool(p) * LIFE_PER_HP, 6);
    expect(hitOf(casting('druid', p, 'wearbear'), 'wearbear', 8)).toBeCloseTo(3.5 * (physicalPool(p) + 2.07) * LIFE_PER_HP, 6);
  });

  test("Fury at 20 points: +100% and +17% a level, +423%, times the casters' pace", () => {
    const p = club();
    expect(hitOf(casting('druid', p, 'fury'), 'fury', 1)).toBeCloseTo(3.5 * (physicalPool(p) + 4.23) * LIFE_PER_HP * 1.5, 6);
  });

  test("Maul: the werebear's +207% and +20% a charge, in one sum", () => {
    const p = club();
    const max = SKILLS.maul.damage!(casting('druid', p, 'maul'), 1).max!;
    const charges = Math.floor(20 / 2) + 3;
    expect(max).toBeCloseTo(3.5 * (physicalPool(p) + 2.07 + 0.2 * charges) * LIFE_PER_HP, 6);
  });
});

describe('the Assassin (HOR-6337)', () => {
  // A Katar: weapons.txt 4-7, its average 5.5.
  const katar = () => hero('assassin', { weapon: item('Katar', 'weapon') });

  test("a charge-up's blow is a plain claw blow, and its elemental synergies never reach it", () => {
    const p = katar();
    const plain = 5.5 * physicalPool(p) * LIFE_PER_HP;
    expect(hitOf(casting('assassin', p, 'tigerStrike'), 'tigerStrike', 8)).toBeCloseTo(plain, 6);
    expect(hitOf(casting('assassin', p, 'fistsOfFire', 3), 'fistsOfFire', 8)).toBeCloseTo(plain * 1.5, 6);
  });

  test("Dragon Claw at 20 points: +50% and +5% a level, +145%, Claw Mastery's synergy in the sum", () => {
    const p = katar();
    expect(hitOf(casting('assassin', p, 'dragonClaw', 0.8), 'dragonClaw', 1)).toBeCloseTo(5.5 * (physicalPool(p) + 1.45 + 0.8) * LIFE_PER_HP, 6);
  });

  test("Dragon Talon's kicks keep today's blow and never crit: D2's kick with Strength, Dexterity and the boots (the owner, 4 Nov)", () => {
    const p = hero('assassin', { weapon: item('Katar', 'weapon') });
    const world = casting('assassin', p, 'dragonTalon');
    expect(hitOf(world, 'dragonTalon', 8)).toBeCloseTo(todays(world, 'dragonTalon', 8), 6);
    expect(critPart(world)).toBe(0);
  });
});

describe('the Amazon (HOR-6337)', () => {
  // A Short Bow: weapons.txt 1-4 two-handed, its average 2.5.
  const bow = (mods: Mod[] = []) => hero('amazon', { weapon: item('Short Bow', 'weapon', mods) });

  test("Multiple Shot's arrows carry three quarters of the weapon (SrcDam 96), gear's elements three quarters too, as D2 scales them", () => {
    const p = bow([{ stat: 'coldMinDamage', value: 10 }, { stat: 'coldMaxDamage', value: 10 }]);
    const world = casting('amazon', p, 'multipleShot');
    expect(hitOf(world, 'multipleShot', 8)).toBeCloseTo((2.5 * physicalPool(p) + 10 * p.might * elementPool(p, 'cold')) * 0.75 * LIFE_PER_HP, 6);
  });

  test("Strafe at 20 points: +5% and +5% a level, +100%, on three quarters of the weapon", () => {
    const p = bow();
    expect(hitOf(casting('amazon', p, 'strafe'), 'strafe', 1)).toBeCloseTo(2.5 * (physicalPool(p) + 1) * 0.75 * LIFE_PER_HP, 6);
  });

  test("Guided Arrow at 20 points +95%, and Widowmaker is Guided Arrow at 20 points", () => {
    const p = bow();
    const d2 = 2.5 * (physicalPool(p) + 0.95) * LIFE_PER_HP;
    expect(hitOf(casting('amazon', p, 'guidedArrow'), 'guidedArrow', 8)).toBeCloseTo(d2, 6);
    expect(hitOf(casting('amazon', p, 'seekerArrow'), 'seekerArrow', 1)).toBeCloseTo(d2, 6);
  });

  test('Impale at 20 points: +300% and +25% a level, +775%, and it never crits', () => {
    const p = hero('amazon', { weapon: item('Javelin', 'weapon') });
    const world = casting('amazon', p, 'impale');
    // A Javelin's thrust: weapons.txt 1-5 (its throw is 6-14), its average 3.
    expect(hitOf(world, 'impale', 8)).toBeCloseTo(3 * (physicalPool(p) + 7.75) * LIFE_PER_HP, 6);
    expect(critPart(world)).toBe(0);
  });
});
