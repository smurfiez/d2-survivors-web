// HOR-4056: ZakarumHeal takes D2's targets (D2MOO AiThink.cpp). A Zakarum priest heals only a Zealot or a Cantor, never
// himself, at 60% or less; a Council Member any monster, himself too. Priests that healed any monster kept a champion
// pack of Specters near them full for a minute in a tier's last wave.
import { describe, expect, test } from 'vitest';
import { extracted, loadD2 } from './classArena.ts';
import { monsterType } from '../src/game/bestiary.ts';
import { HEAL_UNDER, healsOn } from '../src/game/enemies.ts';

const as = (kind: string) => ({ type: monsterType(kind) });

describe.skipIf(!extracted)("ZakarumHeal's targets are D2's (HOR-4056)", () => {
  test('a Zakarum priest heals a Zealot or another Cantor, never himself, a Specter or a Blood Lord', () => {
    loadD2('hell');
    const heirophant = as('cantor6');
    expect(healsOn(heirophant, as('zealot5'))).toBe(true);
    expect(healsOn(heirophant, as('cantor3'))).toBe(true);
    expect(healsOn(heirophant, heirophant)).toBe(false);
    expect(healsOn(heirophant, as('wraith8'))).toBe(false);
    expect(healsOn(heirophant, as('bloodlord5'))).toBe(false);
  });

  test('a Council Member heals any monster, himself too, as D2 does (AITHINK_TargetCallback_HighPriest checks no caster)', () => {
    loadD2('hell');
    const council = as('councilmember3');
    expect(healsOn(council, council)).toBe(true);
    expect(healsOn(council, as('councilmember1'))).toBe(true);
    expect(healsOn(council, as('wraith8'))).toBe(true);
    expect(healsOn(as('baalhighpriest'), as('bloodlord5'))).toBe(true);
  });

  test("a priest heals at D2's 60% or less, the Council under 70%", () => {
    expect(HEAL_UNDER).toEqual({ priest: 0.6, council: 0.7 });
  });
});
