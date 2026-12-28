// HOR-5832, a player (2 Nov): Call to Arms' Battle Orders took a hero from 23k to 26k life, +13%, where its text says
// +56%. Every skill's +% maximum life (skills.txt item_maxhp_percent, itemstatcost.txt op 11) took its share of her own
// life without gear's +Life. D2 1.14d's stat list sums maxhp's base value with every item's maxhp before it runs
// maxhp's ops, and op 11 takes its percent of that sum: gear's +Life counts. Gear's +Vitality (op 9) and Life per
// Level (op 2) are ops of their own, added after: no share is taken of them.
import { describe, expect, test } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy } from './castWorld.ts';
import { evolvedScale } from '../src/game/classes/kit.ts';
import { lycanLife, oakLife } from '../src/game/classes/druid.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { gearCasts, updateGearSkills } from '../src/game/gearSkills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { applyGear, gearTotals, type Item, type Mod } from '../src/game/items.ts';
import { baseLife, gainLevelLife, gainVitality, LIFE_SCALE, lentTotal } from '../src/game/life.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Player, World } from '../src/game/types.ts';
import { PASSIVES, syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;
const item = (id: string, type: Item['type'], mods: Mod[]): Item => ({ id, base: id, type, rarity: 'unique', name: id, level: 90, mods }) as Item;
/** Call to Arms as the measurement wore it: +1 all skills, +6 Battle Orders and Command, +4 Battle Cry, +50 Life. */
const CTA = item('cta', 'weapon', [
  { stat: 'allSkills', value: 1 },
  { stat: 'oskill:battleOrders', value: 6 },
  { stat: 'oskill:battleCommand', value: 6 },
  { stat: 'oskill:battleCry', value: 4 },
  { stat: 'life', value: 50 },
]);
/** The gear each case is played in: none, +3,000 Life (6,000 here), +400 Vitality. */
const GEAR = {
  none: [],
  life: [{ stat: 'life', value: 3000 }],
  vitality: [{ stat: 'vitality', value: 400 }],
} satisfies Record<string, Mod[]>;
type Gear = keyof typeof GEAR;

/** A level-99 hero of `cls` with 300 Vitality of her own, wearing `gear` on her body armour and `worn` beside it. */
function hero(cls: ClassName, gear: Gear, worn: Partial<Record<string, Item>> = {}): Player {
  const p = newPlayer(cls, {} as HeroView);
  p.level = 99;
  gainLevelLife(p, 98);
  gainVitality(p, 300);
  applyGear(p, gearTotals({ ...worn, body: item('armor', 'body', GEAR[gear]) } as never), 1);
  p.life = p.maxLife;
  return p;
}

/** Her own life, gear's and skills' left out: her class's, her levels' and her Vitality's. */
const own = (p: Player) => p.maxLife - lentTotal(p) - (p.gearLife ?? 0);

/** What `play` lends a hero of `cls` in each of GEAR's gear, and her own life. */
function lentIn(cls: ClassName, play: (w: World) => void, worn: Partial<Record<string, Item>> = {}) {
  const lent = (gear: Gear) => {
    const world = castWorld(cls, [dummy(3000, 0)], hero(cls, gear, worn));
    play(world);
    return lentTotal(world.player);
  };
  return { own: own(hero(cls, 'none', worn)), none: lent('none'), life: lent('life'), vitality: lent('vitality') };
}

/** Each case's share is of her own life and gear's +Life: 6,000 more life lends 6,000 times its share more. */
function expectD2Base(cls: ClassName, play: (w: World) => void, worn: Partial<Record<string, Item>> = {}) {
  const { own, none, life, vitality } = lentIn(cls, play, worn);
  const plusLife = 3000 * LIFE_SCALE;
  const gearPlusLife = (worn.weapon?.mods.find((m) => m.stat === 'life')?.value ?? 0) * LIFE_SCALE;
  expect(none).toBeGreaterThan(0);
  // The share it lent without the armour's +Life, of the life op 11 counts there.
  const share = none / (own + gearPlusLife);
  expect(Math.abs(life - share * (own + gearPlusLife + plusLife))).toBeLessThanOrEqual(5);
  // +Vitality's life is op 9's: no share of it.
  expect(Math.abs(vitality - none)).toBeLessThanOrEqual(1);
}

describe("every +% maximum life takes its share of her life with gear's +Life (op 11, HOR-5832)", () => {
  test("Call to Arms' Battle Orders on a ~10,800-life Sorceress with +3,050 Life on her gear: its share of D2's base", () => {
    const p = hero('sorceress', 'life', { weapon: CTA });
    // +400 Vitality's life on top, as the measurement's armour had: in her maximum, out of op 11's base.
    applyGear(p, gearTotals({ head: item('helm', 'head', GEAR.vitality) } as never), 1);
    p.life = p.maxLife;
    const before = p.maxLife;
    const base = own(p) + 3050 * LIFE_SCALE;
    expect(baseLife(p)).toBe(base);
    const world = castWorld('sorceress', [dummy(400, 0)], p);
    castFor(world, build({}), 4, (w) => {
      syncPassives(w.player, {});
      updateGearSkills(w, DT);
    });
    const d2 = gearCasts(world).find((c) => c.id === 'battleOrders')!.d2;
    expect(d2).toBe(8);
    // Cast at 7 or 8: Battle Command's +1 all skills may land after the first Battle Orders, as in D2. A "+N" line is
    // this game's levels (HOR-5884): the evolution's own life at them, 0.35 grown by evolvedScale, with no Shout.
    const share = lentTotal(p) / base;
    expect([7, 8].some((l) => Math.abs(share - 0.35 * evolvedScale('battleOrders', l)) < 0.001)).toBe(true);
    expect(p.maxLife / before - 1).toBeCloseTo((share * base) / before, 6);
    // Of her own and her gear's +Life, where it took its share of 2,272 alone.
    expect(share * base).toBeGreaterThan(3 * share * (base - 3050 * LIFE_SCALE));
  });

  test("Call to Arms' Battle Orders on a Paladin: of his own life and the gear's +Life, never of +Vitality's", () => {
    expectD2Base(
      'paladin',
      (world) =>
        castFor(world, build({}), 4, (w) => {
          syncPassives(w.player, {});
          updateGearSkills(w, DT);
        }),
      { weapon: CTA },
    );
  });

  test("the Barbarian's own Battle Orders", () => {
    expectD2Base('barbarian', (world) => expect(castOnce(world, build({ battleOrders: 5 }), 'battleOrders')).toBe(true));
  });

  test("the Druid's own Oak Sage", () => {
    expectD2Base('druid', (world) => castFor(world, build({ oakSage: 8 }), 3));
  });

  test("Nature's Peace's Oak Sage on a Sorceress (a level 5 charge)", () => {
    expectD2Base('sorceress', (world) => {
      world.player.gearSkills = { 'charge:oakSage:5': 27 };
      castFor(world, build({}), 3, (w) => {
        syncPassives(w.player, {});
        updateGearSkills(w, DT);
      });
    });
  });

  test("the Druid's Werebear form", () => {
    // He takes the form near monsters.
    expectD2Base('druid', (world) => {
      world.enemies[0].x = 80;
      castFor(world, build({ wearbear: 4 }), 2);
    });
  });

  test("gear's Increase Maximum Life (Doombringer's 20%)", () => {
    expectD2Base('paladin', () => {}, { weapon: item('doombringer', 'weapon', [{ stat: 'lifePercent', value: 20 }]) });
  });

  test("the Vitality passive's +20 life a level is D2's +Life on an item: counted too", () => {
    for (const cls of ['druid', 'barbarian'] as const) {
      const p = newPlayer(cls, {} as HeroView);
      const mine = p.maxLife;
      PASSIVES.vitality.apply(p, 5, 0);
      expect(baseLife(p)).toBe(mine + 100);
      PASSIVES.vitality.apply(p, 0, 5);
      expect(baseLife(p)).toBe(mine);
    }
  });

  test('a hero with no +Life on her gear: the base is her own life, as before', () => {
    for (const gear of ['none', 'vitality'] as const) {
      const p = hero('necromancer', gear);
      expect(baseLife(p)).toBe(p.maxLife - (p.gearLife ?? 0));
      expect(baseLife(p)).toBe(own(p));
    }
  });
});

// The Druid's own shares stack (both forms, Lycanthropy, his spirit's Oak Sage life with Spirit Keeper's), and each
// counted an item's +1 skill as 2.5 D2 levels (a skill's 8 over D2's 20 points) or 4 (a passive's 5): at +10 skills
// they lent 8 times his life, and with gear's +Life in op 11's base his life rose ×1.4 on the balance check's Terror
// hero. D2 1.14d's +1 to a skill is one level: Lycanthropy at 20 + 3 is +130%, Oak Sage at 20 + 3 +140%.
describe("the Druid's life shares take an item's +1 skill as D2's one level (HOR-5832)", () => {
  test("Lycanthropy's and the Oak Sage's life past their tree's levels", () => {
    expect(lycanLife(5)).toBeCloseTo(1.15);
    expect(lycanLife(8)).toBeCloseTo(1.3);
    expect(oakLife(8)).toBeCloseTo(1.25);
    expect(oakLife(11)).toBeCloseTo(1.4);
    // Within the tree's levels, as before.
    expect(lycanLife(3)).toBeCloseTo(0.2 + 0.05 * 11);
    expect(oakLife(4)).toBeCloseTo(0.3 + 0.05 * 9);
  });

  test('a Fury and Shock Wave Druid with Spirit of Barbs at +3 skills: both forms, Lycanthropy and the Oak Sage life Barbs keeps', () => {
    const p = newPlayer('druid', {} as HeroView);
    p.level = 92;
    gainLevelLife(p, 91);
    gainVitality(p, 300);
    p.allSkills += 3;
    p.life = p.maxLife;
    const passives = { shapeShifting: 5, spiritKeeper: 5 } as const;
    const world = castWorld('druid', [dummy(80, 0)], p);
    castFor(world, build({ fury: 1, shockWave: 1, spiritOfBarbs: 1 }, passives), 4, (w) => syncPassives(w.player, passives));
    expect(p.passiveLevels?.shapeShifting).toBe(8);
    // Werewolf 25% and Werebear 75%, Lycanthropy at D2's 23, Barbs' maxed Oak Sage at 23 with Spirit Keeper's 60%.
    const share = 0.25 + 0.75 + 1.3 + 1.4 * (1 + 0.12 * 5);
    expect(lentTotal(p) / baseLife(p)).toBeCloseTo(share, 2);
  });
});
