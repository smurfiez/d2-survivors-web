// The Druid's damage on the character screen (HOR-222): what skillDamage.ts shows for a skill is what a cast of it
// deals, hit for hit, cast through updateSkills in a world of still monsters (castWorld.ts): his storms, his summons'
// blows (with Ravenlore and Heart of Wolverine, read off the hero), his creepers' poison and his werewolf's claws.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { startingWeaponAverage } from '../src/game/items.ts';
import { physicalPool } from '../src/game/combat.ts';
import { attackShare } from '../src/game/weaponRecipe.ts';
import { build, castOnce, castWorld, dummy, expectHits, measure } from './castWorld.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { PASSIVES } from '../src/game/upgrades.ts';
import { ARMAGEDDON_PHYSICAL, BEAR_SWING, BOULDER, BOULDER_BURST, BOULDER_FIRE, BOULDER_PHYSICAL, MAUL_MAX, VOLCANO_PHYSICAL, wolfSwing } from '../src/game/classes/druid.ts';

/** castWorld.ts's frame. */
const DT = 1 / 60;
const hero = () => newPlayer('druid', {} as HeroView);
const shownOf = (id: SkillId, level: number, player = hero()) => shownDamage(player, build({ [id]: level }), { id, level })!;

/** Every hit is the shown hit or one of `others` (what the skill leaves on top), and the shown hit lands. */
function expectHitsOrOthers(hits: number[], shown: { min: number } | null, others: number[]) {
  expect(shown).not.toBeNull();
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  expect(hits.some((h) => near(h, shown!.min))).toBe(true);
  for (const h of hits) expect([shown!.min, ...others].some((o) => near(h, o)), `a hit of ${h}`).toBe(true);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the Druid: a shown hit is a real hit', () => {
  const cases: [SkillId, number, [number, number]?, number?][] = [
    ['firestorm', 1],
    ['firestorm', 6],
    ['arcticBlast', 3, [80, 0]],
    ['eruption', 4],
    ['twister', 5],
    ['tornado', 1],
    ['hurricane', 1, [100, 0]],
    ['raven', 2, [120, 0], 6],
  ];
  test.each(cases)('%s at level %i', (id, level, at, seconds) => {
    const { cast, hits, shown } = measure('druid', build({ [id]: level }), id, { at, seconds });
    expect(cast).toBe(true);
    expectHits(hits, shown);
  });

  test('Summon Dire Wolf: its bites, and the spirit wolves and ravens it keeps', () => {
    const { cast, hits, shown } = measure('druid', build({ summonFenris: 1 }), 'summonFenris', { at: [100, 0], seconds: 6 });
    expect(cast).toBe(true);
    // The spirit wolves on Dire Wolf's chain bite as Summon Spirit Wolf's (Dire Wolf adds life); the ravens are a level-8 Raven's.
    expectHitsOrOthers(hits, shown, [shownOf('summonSpiritWolf', 1).min, shownOf('raven', 8).min]);
  });

  test('Summon Spirit Wolf: its bites, and the ravens it keeps', () => {
    const { cast, hits, shown } = measure('druid', build({ summonSpiritWolf: 1 }), 'summonSpiritWolf', { at: [100, 0], seconds: 6 });
    expect(cast).toBe(true);
    expectHitsOrOthers(hits, shown, [shownOf('raven', 8).min]);
  });

  test("Molten Boulder: its boulder, the fire it leaves and its burst", () => {
    const { cast, hits, shown } = measure('druid', build({ moltenBoulder: 1 }), 'moltenBoulder');
    expect(cast).toBe(true);
    // Its physical part on top of its fire (HOR-2842), a hit of its own.
    expectHitsOrOthers(hits, shown, [(shown!.min * BOULDER_FIRE) / BOULDER, (shown!.min * BOULDER_BURST) / BOULDER, shown!.min * BOULDER_PHYSICAL]);
  });

  test("the fire spells' physical part lands on a fire immune, on top of their fire (HOR-2842)", () => {
    expect([BOULDER_PHYSICAL, VOLCANO_PHYSICAL, ARMAGEDDON_PHYSICAL]).toEqual([1, 1, 0.2]);
    for (const [id, seconds] of [['moltenBoulder', 3], ['volcano', 6], ['armageddon', 4]] as const) {
      const learned = build({ [id]: 1 });
      const player = newPlayer('druid', {} as HeroView);
      const immune = dummy(120, 0);
      immune.type = { ...immune.type, immune: ['fire'] };
      const world = castWorld('druid', [immune], player);
      const shown = shownDamage(player, learned, { id, level: 1 })!;
      expect(castOnce(world, learned, id, seconds)).toBe(true);
      const part = shown.min * (id === 'armageddon' ? ARMAGEDDON_PHYSICAL : 1);
      expect(immune.hits.length, id).toBeGreaterThan(0);
      for (const h of immune.hits) expect(Math.abs(h - part) < 1e-6 || Math.abs(h - 2 * part) < 1e-6, `${id}: a hit of ${h}`).toBe(true);
    }
  });

  test("Volcano's rocks, and its core's half-blows", () => {
    const { cast, hits, shown } = measure('druid', build({ volcano: 1 }), 'volcano', { seconds: 6 });
    expect(cast).toBe(true);
    expectHitsOrOthers(hits, shown, [shown!.min * 0.5, shown!.min * VOLCANO_PHYSICAL]);
  });

  test("Armageddon's rocks, and the fires some leave", () => {
    const { cast, hits, shown } = measure('druid', build({ armageddon: 1 }), 'armageddon', { seconds: 4 });
    expect(cast).toBe(true);
    expectHitsOrOthers(hits, shown, [shown!.min * 0.05, shown!.min * ARMAGEDDON_PHYSICAL]);
    // A rock every 0.13 s, however it's cast.
    expect(shown!.recharge).toBeNull();
    expect(shown!.perSecond).toBeCloseTo(shown!.min / 0.13, 6);
  });

  test("Poison Creeper's poison: a second of it as shown, and its bites' token 4 on top", () => {
    const { cast, hits, shown } = measure('druid', build({ plaguePoppy: 3 }), 'plaguePoppy', { at: [80, 0], seconds: 8 });
    expect(cast).toBe(true);
    const ticks = hits.filter((h) => Math.abs(h - shown!.min * DT) < 1e-6);
    expect(ticks.length).toBeGreaterThan(60);
    for (const h of hits) expect(Math.abs(h - shown!.min * DT) < 1e-6 || Math.abs(h - 4) < 1e-6, `a hit of ${h}`).toBe(true);
  });

  test("the werewolf's claws: a weapon blow, his weapon's by D2's recipe (HOR-6337)", () => {
    const player = hero();
    const target = dummy(30, 0);
    const world = castWorld('druid', [target], player);
    const learned = build({ wearwolf: 3 });
    // The form's Attack Rating is crit chance: none here, so every blow is a plain one. His first cast is his claws
    // (HOR-3151: no shift before it).
    strikeStats(player).crit -= 1;
    expect(castOnce(world, learned, 'wearwolf', 1)).toBe(true);
    const shown = shownDamage(player, learned, { id: 'wearwolf', level: 3 })!;
    expectHits(target.hits, shown);
    expect(shown.crit).toBe(0);
    expect(shown.perSecond).toBeCloseTo(shown.min / (wolfSwing(3) * attackShare(player)), 6);
    // A claw of twice the damage, twice the blow: his weapon is its base (no flat damage of the form's own).
    player.blow = { average: 0, flat: 0, physical: 0, elements: {}, attackDamage: 0, elementDamage: 0, d2: { physical: 2 * startingWeaponAverage('druid'), offED: 0 } };
    expect(shownDamage(player, learned, { id: 'wearwolf', level: 3 })!.min).toBeCloseTo(shown.min * 2, 6);
  });

  test("Heart of Wolverine with him raises his summons' blows as they're raised", () => {
    const player = hero();
    const target = dummy(120, 0);
    const world = castWorld('druid', [target], player);
    const plain = shownOf('raven', 4, player).min;
    expect(castOnce(world, build({ heartOfWolverine: 1 }), 'heartOfWolverine', 0.1)).toBe(true);
    const learned = build({ raven: 4 });
    const shown = shownDamage(player, learned, { id: 'raven', level: 4 })!;
    expect(shown.min).toBeGreaterThan(plain);
    expect(castOnce(world, learned, 'raven', 6)).toBe(true);
    expectHits(target.hits, shown);
  });

  test('Strength and Ravenlore raise the shown hit by exactly as much', () => {
    const plain = shownOf('firestorm', 4);
    const player = hero();
    player.might = 1.7;
    const strong = measure('druid', build({ firestorm: 4 }), 'firestorm', { player });
    expectHits(strong.hits, strong.shown);
    expect(strong.shown!.min).toBeCloseTo(plain.min * 1.7, 6);
    const lore = hero();
    PASSIVES.ravenlore.apply(lore, 1, 0);
    const ravens = measure('druid', build({ raven: 3 }, { ravenlore: 1 }), 'raven', { player: lore, seconds: 6 });
    expectHits(ravens.hits, ravens.shown);
    expect(ravens.shown!.min).toBeCloseTo(shownOf('raven', 3).min * 1.15, 6);
  });

  test("the bear's hooks read the helpers their swings use", () => {
    const maul = shownOf('maul', 1);
    // D2's Maul at its one level, D2's 20 (+207%), and +20% a charge in his one sum (HOR-6337).
    const pool = physicalPool(hero());
    expect(maul.max / maul.min).toBeCloseTo((pool + 2.07 + 0.2 * MAUL_MAX) / (pool + 2.07), 6);
    // His swings at his attack rate (HOR-6337 step C): the Club's speed, −10, a tenth faster.
    const swing = BEAR_SWING * attackShare(hero());
    expect(maul.crit).toBe(0);
    expect(maul.perSecond).toBeCloseTo((maul.min + maul.max) / 2 / swing, 6);
    expect(shownOf('wearbear', 2).perSecond).toBeCloseTo(shownOf('wearbear', 2).min / swing, 6);
  });

  test('crits count where the hits go through strike(), never on summons or zones', () => {
    const player = hero();
    strikeStats(player).crit = 0.2;
    expect(shownOf('twister', 2, player).crit).toBe(0.2);
    // A crit doubles a hit's physical part (HOR-4161): Hurricane's cold has none.
    expect(shownOf('hurricane', 1, player).crit).toBe(0);
    expect(shownOf('firestorm', 2, player).crit).toBe(0);
    expect(shownOf('raven', 2, player).crit).toBe(0);
  });

  test('spirits that only give boons show no damage', () => {
    for (const id of ['oakSage', 'heartOfWolverine', 'spiritOfBarbs'] as SkillId[]) expect(shownDamage(hero(), build({ [id]: 1 }), { id, level: 1 })).toBeNull();
  });
});
