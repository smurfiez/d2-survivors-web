// D2 1.14's synergies on the Paladin's holy-element damage: his holy auras' pulse takes its Resist aura's and
// Salvation's (HOR-2068), and Fist of the Heavens counts Holy Bolt's levels as D2's points (HOR-2038).
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { partSynergies, synergiesOf } from '../src/game/skills.ts';
import { passiveDamage, shownDamage } from '../src/game/skillDamage.ts';
import { evolvedBoost, SYNERGY_SCALE } from '../src/game/classes/kit.ts';
import { newPlayer } from '../src/game/player.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { PassiveId } from '../src/game/classes/index.ts';

const paladin = (passives: Partial<Record<PassiveId, number>> = {}) => {
  const p = newPlayer('paladin', {} as HeroView);
  syncPassives(p, passives);
  return p;
};
const pulse = (passives: Partial<Record<PassiveId, number>>, id: PassiveId) => passiveDamage(paladin(passives)).find((d) => d.id === id)!;

describe("the holy auras' pulse takes D2's synergies (HOR-2068)", () => {
  // skills.txt EDmgSymPerCalc: skill('Resist X'.blvl)*par8 + skill('Salvation'.blvl)*par7. A level here is 4 of D2's
  // hard points: Resist at 2 is 8 points, Salvation at 4 is 16.
  test.each([
    ['holyFire', 'resistFire', 18, 6],
    ['holyFreeze', 'resistCold', 15, 7],
    ['holyShock', 'resistLightning', 12, 4],
  ] as const)('%s at 3 with %s at 2 and Salvation at 4: +%i% and +%i% a hard point', (aura, resist, par8, par7) => {
    const plain = pulse({ [aura]: 3 }, aura);
    const raised = pulse({ [aura]: 3, [resist]: 2, salvation: 4 }, aura);
    expect(raised.level).toBe(3);
    expect(raised.min / plain.min).toBeCloseTo(1 + (8 * par8 + 16 * par7) / 100, 9);
    // The other element's resist aura raises nothing.
    const other = resist === 'resistFire' ? 'resistCold' : 'resistFire';
    expect(pulse({ [aura]: 3, [other]: 5 }, aura).min).toBeCloseTo(plain.min, 9);
  });

  test("a pulse in the run deals the shown hit, its synergies in it", () => {
    const passives = { holyShock: 2, resistLightning: 5, salvation: 1 };
    const player = paladin(passives);
    const shown = passiveDamage(player).find((d) => d.id === 'holyShock')!;
    // 1 + (20 × 12 + 4 × 4) / 100.
    expect(shown.min / pulse({ holyShock: 2 }, 'holyShock').min).toBeCloseTo(3.56, 9);
    const target = dummy(100, 0);
    // Holy Shield starts his upkeep, which pulses his auras, and strikes nothing itself.
    castFor(castWorld('paladin', [target], player), build({ holyShield: 1 }, passives), 2.5);
    expect(target.hits.length).toBeGreaterThan(0);
    for (const hit of target.hits) expect(hit).toBeCloseTo(shown.min, 6);
  });

  test("gear's +skills raise the aura's level, never its synergies' hard points", () => {
    const p = paladin({ holyShock: 3, resistLightning: 2 });
    const before = passiveDamage(p).find((d) => d.id === 'holyShock')!.min;
    p.skillLevels = { resistLightning: 3 };
    syncPassives(p, { holyShock: 3, resistLightning: 2 });
    expect(passiveDamage(p).find((d) => d.id === 'holyShock')!.min).toBeCloseTo(before, 9);
  });
});

describe("Fist of the Heavens' synergies are D2's (HOR-2038)", () => {
  // Its sky bolt: skills.txt EDmgSymPerCalc skill('Holy Shock'.blvl)*par8, 7%. Its holy bolts: missiles.txt
  // fistoftheheavensbolt skill('Holy Bolt'.blvl)*15. Each at SYNERGY_SCALE, a level as D2's points: Holy Shock's 5 and
  // Holy Bolt's 8 are 20 each.
  test("Holy Bolt's levels count D2's 2.5 points each, Holy Shock's 4, as every tree top's sources do", () => {
    const of = (from: string) => synergiesOf('fistOfTheHeavens').find((s) => s.from === from)!;
    expect(of('holyBolt')).toEqual({ from: 'holyBolt', perLevel: Math.round(15 * SYNERGY_SCALE * 2.5), part: 'magic' });
    expect(of('holyShock')).toEqual({ from: 'holyShock', perLevel: Math.round(7 * SYNERGY_SCALE * 4), part: 'lightning' });
  });

  test("evolved from a maxed Holy Bolt, with Holy Shock at 5: D2's 20 points of each", () => {
    const learned = build({ fistOfTheHeavens: 1 }, { holyShock: 5 });
    const parts = partSynergies('fistOfTheHeavens', learned)!;
    // D2's 300% and 140%, at SYNERGY_SCALE: 150% (19% a level, 152%) and 70%.
    expect(parts.magic).toBeCloseTo(1.52, 9);
    expect(parts.lightning).toBeCloseTo(0.7, 9);
    const player = paladin({ holyShock: 5 });
    const shown = shownDamage(player, learned, { id: 'fistOfTheHeavens', level: 1 })!;
    expect(shown.min).toBeCloseTo(110 * player.might * player.mastery.lightning * 1.7 * evolvedBoost(1), 6);
  });

  test('its holy bolts deal 30 with 152% from Holy Bolt', () => {
    const player = paladin();
    const target = dummy(120, 0);
    castFor(castWorld('paladin', [target], player), build({ fistOfTheHeavens: 1 }), 1.5);
    const holy = 30 * player.might * player.mastery.magic * 2.52 * evolvedBoost(1);
    expect(target.hits.some((h) => Math.abs(h - holy) < 1e-6)).toBe(true);
  });
});
