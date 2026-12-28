// HOR-1138: D2's Holy Fire, Holy Freeze and Holy Shock add Param5 times their damage to the Paladin's own attacks, as
// their element (skills.txt passivestat1-2: enms/exms × par5 / 256), with the Resist aura's and Salvation's synergies.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import { holyAttack } from '../src/game/classes/paladin.ts';
import { newPlayer } from '../src/game/player.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Element, Player } from '../src/game/types.ts';

const paladin = (passives: Record<string, number> = {}) => {
  const p = newPlayer('paladin', {} as HeroView);
  syncPassives(p, passives);
  return p;
};

describe("the holy auras' damage on his attacks (skills.txt Param5)", () => {
  // At card level 5, D2's 20 hard points. Holy Fire: EMin 2 and EMax 6, +1/+2/+3 a level to 20, HitShift 7 (half),
  // times 6: 18.5-20.5 × 6. Holy Freeze: 37-38 × 5. Holy Shock: 1 (passivecalc1) to 10 + 7×6 + 8×8 + 4×10 = 156, × 6.
  test.each([
    ['holyFire', 6 * (18.5 + 20.5) / 2],
    ['holyFreeze', 5 * (37 + 38) / 2],
    ['holyShock', 6 * (1 + 156) / 2],
  ] as const)('%s at 5 adds D2 20 points\' average', (id, average) => {
    expect(holyAttack(paladin({ [id]: 5 }), id, 5)).toBeCloseTo(average);
  });

  test("Resist Lightning's +12% and Salvation's +4% a hard point (Param8, Param7) raise Holy Shock's, never its least 1", () => {
    const p = paladin({ holyShock: 5, resistLightning: 5, salvation: 5 });
    // 1 + (20 × 12 + 20 × 4) / 100 = 4.2.
    expect(holyAttack(p, 'holyShock', 5)).toBeCloseTo((6 * (1 + 156 * 4.2)) / 2);
  });

  test('none without the aura', () => {
    expect(holyAttack(paladin(), 'holyShock', 0)).toBe(0);
  });
});

/** The monster's hits from 3 s of Zeal by a Paladin with `passives`. */
function zealOn(target: Dummy, passives: Record<string, number>) {
  const p: Player = paladin(passives);
  castFor(castWorld('paladin', [target], p), build({ zeal: 1 }), 3);
  return target.hits.reduce((sum, h) => sum + h, 0);
}

function resisting(resists: Partial<Record<Element, number>>): Dummy {
  const e = dummy(30, 0);
  e.type = { ...e.type, resists, immune: (Object.keys(resists) as Element[]).filter((k) => resists[k]! >= 100) };
  return e;
}

describe('Zeal with Holy Shock (HOR-1138)', () => {
  test("his blows hit harder with the aura, and its share is lightning: a lightning immune doesn't take it", () => {
    const bare = zealOn(dummy(30, 0), {});
    const shocked = zealOn(dummy(30, 0), { holyShock: 5 });
    expect(shocked).toBeGreaterThan(bare * 1.5);
    const immune = zealOn(resisting({ lightning: 110 }), { holyShock: 5 });
    expect(immune).toBeLessThan(shocked * 0.5);
  });
});
