// The character screen's damage for the Paladin (HOR-222): what skillDamage.ts shows for a skill is what a cast of it
// deals, hit for hit, cast through updateSkills in a world of still monsters (castWorld.ts).
import { describe, expect, test } from 'vitest';
import { startingWeaponAverage } from '../src/game/items.ts';
import { build, castOnce, castWorld, dummy, expectHits, type Dummy } from './castWorld.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import { partSynergies, synergyBonus, type Learned } from '../src/game/skills.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { evolvedBoost } from '../src/game/classes/kit.ts';
import type { Player } from '../src/game/types.ts';

const hero = () => newPlayer('paladin', {} as HeroView);
// His sword reaches past his body and the monster's: a monster right beside him.
const CLOSE: [number, number] = [30, 0];

/** Like measure(), with monsters standing at `at` instead of one; `undead` makes them monstats undead (Holy Bolt's). */
function measureAt(id: SkillId, learned: Learned, at: [number, number][], o: { player?: Player; undead?: boolean } = {}) {
  const player = o.player ?? hero();
  const dummies: Dummy[] = at.map(([x, y]) => {
    const d = dummy(x, y);
    if (o.undead) d.type = { ...d.type, undead: true };
    return d;
  });
  const world = castWorld('paladin', dummies, player);
  const level = learned.skills.find((s) => s.id === id)!.level;
  const shown = shownDamage(player, learned, { id, level });
  const cast = castOnce(world, learned, id);
  return { cast, hits: dummies.flatMap((d) => d.hits), shown };
}

/** A ring of monsters `r` out, close enough together that whatever sweeps round him at that distance meets one. */
const ring = (r: number, n = 16): [number, number][] =>
  Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r]);

describe('the Paladin: a shown hit is a real hit', () => {
  const cases: [SkillId, number, [number, number]][] = [
    ['holyBolt', 4, [120, 0]],
    ['zeal', 1, CLOSE],
    ['zeal', 7, CLOSE],
    ['charge', 3, [120, 0]],
    ['smite', 5, CLOSE],
    ['sacrifice', 2, CLOSE],
    ['vengeance', 4, CLOSE],
    ['fanaticZeal', 1, CLOSE],
    ['exile', 1, [120, 0]],
    ['rusthandle', 1, CLOSE],
    ['almaNegra', 1, CLOSE],
    ['bloodrise', 1, CLOSE],
  ];
  test.each(cases)('%s at level %i', (id, level, at) => {
    // Not undead (the dummy isn't): Holy Bolt hits the undead double.
    const { cast, hits, shown } = measureAt(id, build({ [id]: level }), [at]);
    expect(cast).toBe(true);
    expectHits(hits, shown);
  });

  test.each([
    ['blessedHammer', 6],
    ['hammerOfZakarum', 1],
  ] as [SkillId, number][])('%s at level %i: every hammer that meets a monster deals the shown hit', (id, level) => {
    const { cast, hits, shown } = measureAt(id, build({ [id]: level }), ring(70));
    expect(cast).toBe(true);
    expectHits(hits, shown);
  });

  test('Holy Bolt hits the undead double', () => {
    // Undead by monstats (MonsterType.undead), as every extracted monster is marked, not by its kind (HOR-1032).
    const { hits, shown } = measureAt('holyBolt', build({ holyBolt: 3 }), [[120, 0]], { undead: true });
    expect(hits.length).toBeGreaterThan(0);
    for (const hit of hits) expect(hit).toBeCloseTo(shown!.min * 2, 6);
  });

  test("Charge's target takes the dash and the blow at its end, the two hits shown", () => {
    const { hits, shown } = measureAt('charge', build({ charge: 3 }), [[120, 0]], {});
    expect(shown!.hits).toBe(2);
    expect([...hits].sort((a, b) => a - b)).toEqual([shown!.min, shown!.max]);
  });

  test("Vengeance's three parts each at their element's attack power, its synergies once, after its weapon's blow", () => {
    const player = hero();
    player.mastery.fire = 1.4;
    player.mastery.cold = 1.1;
    const learned = build({ vengeance: 3 }, { resistFire: 2 });
    const { hits, shown } = measureAt('vengeance', learned, [CLOSE], { player });
    // The weapon's blow first, as D2 1.14d's Vengeance strikes with it (HOR-5087), then fire, cold and lightning.
    expect(hits.length).toBe(4);
    expectHits(hits, shown);
    expect(Math.min(...hits)).toBeCloseTo(shown!.min, 6);
    expect(Math.max(...hits)).toBeCloseTo(shown!.max, 6);
    // Resist Fire's raises its fire part alone, as D2's calc1 (HOR-1041).
    const fire = partSynergies('vengeance', learned)!.fire!;
    expect(fire).toBeGreaterThan(0);
    const parts = hits.slice(1);
    expect(Math.max(...parts) / Math.min(...parts)).toBeCloseTo(1.4 * (1 + fire), 9);
  });

  test("Fist of the Heavens: its bolt from the sky as shown, the holy bolts bursting from it on top", () => {
    const player = hero();
    const { cast, hits, shown } = measureAt('fistOfTheHeavens', build({ fistOfTheHeavens: 1 }), [[120, 0]], { player });
    expect(cast).toBe(true);
    // Holy Bolt's synergy (its base, at its 8 levels) raises the holy bolts alone, as D2's missiles.txt has it (HOR-1041).
    const holy = 30 * player.might * player.mastery.magic * (1 + synergyBonus('fistOfTheHeavens', build({ fistOfTheHeavens: 1 }), 'magic')) * evolvedBoost(1);
    expect(holy).toBeGreaterThan(30 * player.might * player.mastery.magic * evolvedBoost(1));
    expect(hits.filter((h) => Math.abs(h - shown!.min) < 1e-6).length).toBe(1);
    for (const hit of hits) expect([shown!.min, holy].some((v) => Math.abs(v - hit) < 1e-6)).toBe(true);
  });

  test('Herald of Zakarum: its blows as shown, the holy burst at each stop on top', () => {
    const player = hero();
    const { cast, hits, shown } = measureAt('holyCharge', build({ holyCharge: 1 }), [[120, 0]], { player });
    expect(cast).toBe(true);
    const burst = 45 * player.might * player.mastery.magic * (1 + shown!.synergy) * evolvedBoost(1);
    expect(hits.some((h) => Math.abs(h - shown!.min) < 1e-6)).toBe(true);
    for (const hit of hits) expect([shown!.min, burst].some((v) => Math.abs(v - hit) < 1e-6)).toBe(true);
  });

  test("Holy Shield's smite at what it blocks: struck, no rate a second (its hook against its own numbers)", () => {
    // A block needs a monster's blow at him, which the still dummies never strike.
    const player = hero();
    player.might = 1.3;
    const shown = shownDamage(player, build({ holyShield: 2 }), { id: 'holyShield', level: 2 })!;
    expect(shown.min).toBeCloseTo((15 + 6) * 1.3 * player.mastery.magic, 9);
    expect(shown.perSecond).toBeNull();
  });

  test("a weapon skill's hit grows with the weapon's damage by exactly as much", () => {
    const plain = measureAt('sacrifice', build({ sacrifice: 4 }), [CLOSE]);
    const player = hero();
    // A sword of twice the damage: D2's recipe's base (HOR-6337).
    player.blow = { average: 0, flat: 0, physical: 0, elements: {}, attackDamage: 0, elementDamage: 0, d2: { physical: 2 * startingWeaponAverage('paladin'), offED: 0 } };
    const armed = measureAt('sacrifice', build({ sacrifice: 4 }), [CLOSE], { player });
    expectHits(armed.hits, armed.shown);
    expect(armed.shown!.min / plain.shown!.min).toBeCloseTo(2, 9);
    expect(armed.hits[0] / plain.hits[0]).toBeCloseTo(2, 9);
    // A spell's doesn't.
    const bolt = shownDamage(player, build({ holyBolt: 4 }), { id: 'holyBolt', level: 4 })!;
    expect(bolt.min).toBeCloseTo(shownDamage(hero(), build({ holyBolt: 4 }), { id: 'holyBolt', level: 4 })!.min, 9);
  });

  test("his blows crit on Blessed Aim's chance, his spells never", () => {
    const player = hero();
    strikeStats(player).crit = 1;
    const { hits, shown } = measureAt('zeal', build({ zeal: 2 }), [CLOSE], { player });
    expect(hits.length).toBeGreaterThan(0);
    for (const hit of hits) expect(hit).toBeCloseTo(shown!.min * 2, 6);
    expect(shown!.crit).toBe(1);
    expect(shownDamage(player, build({ blessedHammer: 2 }), { id: 'blessedHammer', level: 2 })!.crit).toBe(0);
  });

  test('Conversion shows no damage: its converted hit with their own', () => {
    expect(shownDamage(hero(), build({ conversion: 3 }), { id: 'conversion', level: 3 })).toBeNull();
  });
});
